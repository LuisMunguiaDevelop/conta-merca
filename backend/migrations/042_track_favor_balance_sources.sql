-- Tracks where applied favor balance comes from. credited_amount keeps meaning
-- "what the order generated": it is part of the effective paid formula, so usage
-- is stored in order_favor_allocations instead of being subtracted from it.
LOCK TABLE public.clients, public.orders, public.payments, public.order_favor_credits
  IN SHARE ROW EXCLUSIVE MODE;

CREATE TABLE public.manual_favor_credits (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  client_id BIGINT NOT NULL REFERENCES public.clients(id) ON DELETE CASCADE,
  amount NUMERIC NOT NULL CHECK (amount > 0),
  description TEXT NOT NULL CHECK (BTRIM(description) <> ''),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX manual_favor_credits_client_idx ON public.manual_favor_credits(client_id);

-- Both sources are NULL only if the balance was written outside the tracked functions.
CREATE TABLE public.order_favor_allocations (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  payment_id BIGINT NOT NULL REFERENCES public.payments(id) ON DELETE CASCADE,
  source_order_id BIGINT REFERENCES public.order_favor_credits(order_id) ON DELETE RESTRICT,
  source_manual_id BIGINT REFERENCES public.manual_favor_credits(id) ON DELETE RESTRICT,
  amount NUMERIC NOT NULL CHECK (amount > 0),
  is_backfill BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (num_nonnulls(source_order_id, source_manual_id) <= 1)
);
CREATE INDEX order_favor_allocations_payment_idx ON public.order_favor_allocations(payment_id);
CREATE INDEX order_favor_allocations_order_idx ON public.order_favor_allocations(source_order_id);
CREATE INDEX order_favor_allocations_manual_idx ON public.order_favor_allocations(source_manual_id);

-- Consumption order: manual balances first (they predate the system), then orders by number.
CREATE FUNCTION public.get_client_favor_sources(p_client_id BIGINT)
RETURNS TABLE(
  source_order_id BIGINT, source_manual_id BIGINT, description TEXT,
  created_at TIMESTAMPTZ, generated NUMERIC, used NUMERIC, available NUMERIC
)
LANGUAGE sql
STABLE
SET search_path = public
AS $$
  SELECT s.order_id, s.manual_id, s.description, s.created_at,
         s.amount, s.used, s.amount - s.used
  FROM (
    SELECT NULL::BIGINT AS order_id, m.id AS manual_id, m.description, m.created_at, m.amount,
           COALESCE((SELECT SUM(a.amount) FROM public.order_favor_allocations a
                     WHERE a.source_manual_id = m.id), 0) AS used
    FROM public.manual_favor_credits m
    WHERE m.client_id = p_client_id
    UNION ALL
    SELECT c.order_id, NULL::BIGINT, c.description, c.updated_at, c.credited_amount,
           COALESCE((SELECT SUM(a.amount) FROM public.order_favor_allocations a
                     WHERE a.source_order_id = c.order_id), 0)
    FROM public.order_favor_credits c
    JOIN public.orders o ON o.id = c.order_id
    WHERE o.client_id = p_client_id AND c.credited_amount > 0
  ) s
  ORDER BY (s.manual_id IS NULL), s.manual_id, s.order_id;
$$;

-- Callers must hold the client row lock.
CREATE FUNCTION public.allocate_favor_payment(
  p_payment_id BIGINT, p_client_id BIGINT, p_amount NUMERIC, p_is_backfill BOOLEAN
)
RETURNS void
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  source RECORD;
  remaining NUMERIC := p_amount;
  taken NUMERIC;
BEGIN
  FOR source IN
    SELECT * FROM public.get_client_favor_sources(p_client_id) s WHERE s.available > 0
  LOOP
    EXIT WHEN remaining <= 0;
    taken := LEAST(remaining, source.available);
    INSERT INTO public.order_favor_allocations(
      payment_id, source_order_id, source_manual_id, amount, is_backfill
    ) VALUES (
      p_payment_id, source.source_order_id, source.source_manual_id, taken, p_is_backfill
    );
    remaining := remaining - taken;
  END LOOP;

  IF remaining > 0 THEN
    INSERT INTO public.order_favor_allocations(payment_id, amount, is_backfill)
    VALUES (p_payment_id, remaining, p_is_backfill);
  END IF;
END;
$$;

CREATE FUNCTION public.add_manual_favor_credit(
  p_client_id BIGINT, p_amount NUMERIC, p_description TEXT
)
RETURNS TABLE(credit_id BIGINT, client_balance NUMERIC)
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  rounded_amount NUMERIC := ROUND(p_amount, 2);
  new_id BIGINT;
  new_balance NUMERIC;
BEGIN
  IF rounded_amount IS NULL OR rounded_amount <= 0 THEN
    RAISE EXCEPTION 'Favor amount must be greater than zero.';
  END IF;

  UPDATE public.clients
  SET favor_balance = ROUND(COALESCE(favor_balance, 0) + rounded_amount, 2)
  WHERE id = p_client_id
  RETURNING favor_balance INTO new_balance;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Client % was not found.', p_client_id;
  END IF;

  INSERT INTO public.manual_favor_credits(client_id, amount, description)
  VALUES (p_client_id, rounded_amount, BTRIM(p_description))
  RETURNING id INTO new_id;

  RETURN QUERY SELECT new_id, new_balance;
END;
$$;

CREATE FUNCTION public.remove_manual_favor_credit(p_credit_id BIGINT)
RETURNS NUMERIC
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  credit_client_id BIGINT;
  credit_amount NUMERIC;
  current_balance NUMERIC;
BEGIN
  SELECT m.client_id INTO credit_client_id
  FROM public.manual_favor_credits m WHERE m.id = p_credit_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'El saldo manual ya no existe.';
  END IF;

  SELECT favor_balance INTO current_balance
  FROM public.clients WHERE id = credit_client_id FOR UPDATE;

  IF EXISTS (SELECT 1 FROM public.order_favor_allocations WHERE source_manual_id = p_credit_id) THEN
    RAISE EXCEPTION 'Este saldo ya se usó en una orden y no se puede eliminar.';
  END IF;

  DELETE FROM public.manual_favor_credits WHERE id = p_credit_id
  RETURNING amount INTO credit_amount;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'El saldo manual ya no existe.';
  END IF;
  IF current_balance < credit_amount THEN
    RAISE EXCEPTION 'El saldo del cliente es menor que el monto a eliminar.';
  END IF;

  UPDATE public.clients
  SET favor_balance = ROUND(favor_balance - credit_amount, 2)
  WHERE id = credit_client_id
  RETURNING favor_balance INTO current_balance;
  RETURN current_balance;
END;
$$;

-- Deleting an applied-favor payment gives the money back to the client.
CREATE FUNCTION public.restore_favor_on_payment_delete()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  UPDATE public.clients c
  SET favor_balance = ROUND(COALESCE(c.favor_balance, 0) + COALESCE(OLD.amount, 0), 2)
  FROM public.orders o
  WHERE o.id = OLD."order" AND c.id = o.client_id;
  RETURN OLD;
END;
$$;

CREATE TRIGGER payments_restore_favor
AFTER DELETE ON public.payments
FOR EACH ROW
WHEN (UPPER(BTRIM(COALESCE(OLD.type, ''))) = 'SALDO A FAVOR APLICADO')
EXECUTE FUNCTION public.restore_favor_on_payment_delete();

-- Same as migration 028, plus the allocation of the applied amount to its sources.
CREATE OR REPLACE FUNCTION public.apply_order_favor(
  p_order_id BIGINT,
  p_amount NUMERIC,
  p_description TEXT,
  p_date DATE,
  p_account_id BIGINT
)
RETURNS TABLE(payment_id BIGINT, client_balance NUMERIC)
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  order_client_id BIGINT;
  order_total NUMERIC;
  real_paid NUMERIC;
  favor_applied NUMERIC;
  recorded_credit NUMERIC;
  effective_paid NUMERIC;
  amount_left NUMERIC;
  available_balance NUMERIC;
  applied_amount NUMERIC;
  inserted_payment_id BIGINT;
BEGIN
  SELECT o.client_id, COALESCE(o.total, o.subtotal, 0)
  INTO order_client_id, order_total
  FROM public.orders o
  WHERE o.id = p_order_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Order % was not found.', p_order_id;
  END IF;

  SELECT COALESCE(favor_balance, 0)
  INTO available_balance
  FROM public.clients
  WHERE id = order_client_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Client % was not found.', order_client_id;
  END IF;

  SELECT COALESCE(SUM(p.amount), 0)
  INTO real_paid
  FROM public.payments p
  WHERE p."order" = p_order_id
    AND COALESCE(UPPER(BTRIM(p.type)), '') <> 'SALDO A FAVOR APLICADO';

  SELECT COALESCE(SUM(p.amount), 0)
  INTO favor_applied
  FROM public.payments p
  WHERE p."order" = p_order_id
    AND COALESCE(UPPER(BTRIM(p.type)), '') = 'SALDO A FAVOR APLICADO';

  SELECT COALESCE(c.credited_amount, 0)
  INTO recorded_credit
  FROM public.order_favor_credits c
  WHERE c.order_id = p_order_id;

  IF NOT FOUND THEN
    recorded_credit := 0;
  END IF;

  effective_paid := GREATEST(
    ROUND(real_paid - recorded_credit + favor_applied, 2),
    0
  );
  amount_left := GREATEST(order_total - effective_paid, 0);
  applied_amount := LEAST(COALESCE(p_amount, 0), available_balance, amount_left);

  IF applied_amount <= 0 THEN
    RAISE EXCEPTION 'There is no available favor balance or amount left to apply.';
  END IF;

  INSERT INTO public.payments(
    "order", amount, type, description, date, confirmed, account
  )
  VALUES (
    p_order_id,
    applied_amount,
    'SALDO A FAVOR APLICADO',
    NULLIF(BTRIM(COALESCE(p_description, '')), ''),
    p_date,
    TRUE,
    p_account_id
  )
  RETURNING id INTO inserted_payment_id;

  PERFORM public.allocate_favor_payment(inserted_payment_id, order_client_id, applied_amount, FALSE);

  UPDATE public.clients
  SET favor_balance = ROUND(COALESCE(favor_balance, 0) - applied_amount, 2)
  WHERE id = order_client_id
  RETURNING favor_balance INTO available_balance;

  UPDATE public.orders
  SET payed = GREATEST(
        ROUND(real_paid - recorded_credit + favor_applied + applied_amount, 2),
        0
      ),
      payed_check = ROUND(real_paid - recorded_credit + favor_applied + applied_amount, 2) >= order_total
  WHERE id = p_order_id;

  RETURN QUERY SELECT inserted_payment_id, available_balance;
END;
$$;

-- Balance typed by hand so far = current balance + already applied - generated by orders.
DO $$
DECLARE
  item RECORD;
BEGIN
  FOR item IN
    SELECT c.id,
           ROUND(COALESCE(c.favor_balance, 0)
             + COALESCE((SELECT SUM(p.amount) FROM public.payments p
                         JOIN public.orders o ON o.id = p."order"
                         WHERE o.client_id = c.id
                           AND UPPER(BTRIM(COALESCE(p.type, ''))) = 'SALDO A FAVOR APLICADO'), 0)
             - COALESCE((SELECT SUM(f.credited_amount) FROM public.order_favor_credits f
                         JOIN public.orders o ON o.id = f.order_id
                         WHERE o.client_id = c.id), 0), 2) AS manual_amount
    FROM public.clients c
    ORDER BY c.id
  LOOP
    IF item.manual_amount < 0 THEN
      RAISE EXCEPTION 'Client % favor balance does not reconcile (%).', item.id, item.manual_amount;
    ELSIF item.manual_amount > 0 THEN
      INSERT INTO public.manual_favor_credits(client_id, amount, description)
      VALUES (item.id, item.manual_amount, 'Saldo capturado antes del rastreo');
    END IF;
  END LOOP;

  FOR item IN
    SELECT p.id, p.amount, o.client_id
    FROM public.payments p
    JOIN public.orders o ON o.id = p."order"
    WHERE UPPER(BTRIM(COALESCE(p.type, ''))) = 'SALDO A FAVOR APLICADO' AND p.amount > 0
    ORDER BY p.id
  LOOP
    PERFORM public.allocate_favor_payment(item.id, item.client_id, item.amount, TRUE);
  END LOOP;
END;
$$;

ALTER TABLE public.manual_favor_credits ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.order_favor_allocations ENABLE ROW LEVEL SECURITY;
CREATE POLICY authenticated_access ON public.manual_favor_credits
  FOR ALL TO authenticated
  USING (public.is_authenticated()) WITH CHECK (public.is_authenticated());
CREATE POLICY authenticated_access ON public.order_favor_allocations
  FOR ALL TO authenticated
  USING (public.is_authenticated()) WITH CHECK (public.is_authenticated());
REVOKE ALL ON TABLE public.manual_favor_credits, public.order_favor_allocations FROM PUBLIC;
GRANT ALL ON TABLE public.manual_favor_credits, public.order_favor_allocations TO authenticated;
GRANT USAGE, SELECT ON SEQUENCE public.manual_favor_credits_id_seq,
  public.order_favor_allocations_id_seq TO authenticated;
