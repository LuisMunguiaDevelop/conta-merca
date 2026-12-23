DROP FUNCTION IF EXISTS public.get_order_favor_status(BIGINT);

CREATE OR REPLACE FUNCTION public.get_order_favor_status(p_order_id BIGINT)
RETURNS TABLE(overpayment NUMERIC, credited_amount NUMERIC, pending_amount NUMERIC, effective_paid NUMERIC, amount_due NUMERIC)
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  order_total NUMERIC;
  real_paid NUMERIC;
  favor_applied NUMERIC;
  recorded_credit NUMERIC;
  effective_paid_value NUMERIC;
BEGIN
  SELECT COALESCE(o.total, o.subtotal, 0)
  INTO order_total
  FROM public.orders o
  WHERE o.id = p_order_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Order % was not found.', p_order_id;
  END IF;

  SELECT COALESCE(SUM(p.amount), 0)
  INTO real_paid
  FROM public.payments p
  WHERE p."order" = p_order_id
    AND p.confirmed = TRUE
    AND COALESCE(UPPER(BTRIM(p.type)), '') <> 'SALDO A FAVOR APLICADO';

  SELECT COALESCE(SUM(p.amount), 0)
  INTO favor_applied
  FROM public.payments p
  WHERE p."order" = p_order_id
    AND p.confirmed = TRUE
    AND COALESCE(UPPER(BTRIM(p.type)), '') = 'SALDO A FAVOR APLICADO';

  SELECT COALESCE(c.credited_amount, 0)
  INTO recorded_credit
  FROM public.order_favor_credits c
  WHERE c.order_id = p_order_id;

  IF NOT FOUND THEN
    recorded_credit := 0;
  END IF;

  effective_paid_value := GREATEST(
    ROUND(real_paid - recorded_credit + favor_applied, 2),
    0
  );

  RETURN QUERY SELECT
    GREATEST(ROUND(effective_paid_value - order_total, 2), 0),
    recorded_credit,
    GREATEST(
      ROUND(GREATEST(real_paid - order_total, 0) - recorded_credit, 2),
      0
    ),
    effective_paid_value,
    GREATEST(ROUND(order_total - effective_paid_value, 2), 0);
END;
$$;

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
    AND p.confirmed = TRUE
    AND COALESCE(UPPER(BTRIM(p.type)), '') <> 'SALDO A FAVOR APLICADO';

  SELECT COALESCE(SUM(p.amount), 0)
  INTO favor_applied
  FROM public.payments p
  WHERE p."order" = p_order_id
    AND p.confirmed = TRUE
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
