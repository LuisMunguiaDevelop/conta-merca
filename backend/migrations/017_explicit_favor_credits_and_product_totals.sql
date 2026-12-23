ALTER TABLE public.order_favor_credits
  ADD COLUMN IF NOT EXISTS description TEXT;

CREATE OR REPLACE FUNCTION public.sync_order_favor(
  p_order_id BIGINT,
  p_description TEXT DEFAULT NULL
)
RETURNS TABLE(credited_amount NUMERIC, client_balance NUMERIC)
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  order_client_id BIGINT;
  order_total NUMERIC;
  paid_amount NUMERIC;
  overpayment NUMERIC;
  previous_credit NUMERIC;
  credit_delta NUMERIC;
  updated_balance NUMERIC;
  normalized_description TEXT;
BEGIN
  SELECT o.client_id, COALESCE(o.total, o.subtotal, 0)
  INTO order_client_id, order_total
  FROM public.orders o
  WHERE o.id = p_order_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Order % was not found.', p_order_id;
  END IF;

  SELECT COALESCE(SUM(p.amount), 0)
  INTO paid_amount
  FROM public.payments p
  WHERE p."order" = p_order_id
    AND p.confirmed = TRUE
    AND COALESCE(UPPER(BTRIM(p.type)), '') <> 'SALDO A FAVOR APLICADO';

  overpayment := GREATEST(ROUND(paid_amount - order_total, 2), 0);
  normalized_description := NULLIF(BTRIM(COALESCE(p_description, '')), '');

  SELECT c.credited_amount
  INTO previous_credit
  FROM public.order_favor_credits c
  WHERE c.order_id = p_order_id
  FOR UPDATE;

  IF NOT FOUND THEN
    previous_credit := 0;
  END IF;

  credit_delta := GREATEST(overpayment - previous_credit, 0);

  IF credit_delta > 0 THEN
    UPDATE public.clients
    SET favor_balance = ROUND(COALESCE(favor_balance, 0) + credit_delta, 2)
    WHERE id = order_client_id
    RETURNING favor_balance INTO updated_balance;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Client % was not found.', order_client_id;
    END IF;

    INSERT INTO public.order_favor_credits(order_id, credited_amount, description, updated_at)
    VALUES (p_order_id, overpayment, normalized_description, NOW())
    ON CONFLICT (order_id) DO UPDATE
    SET credited_amount = EXCLUDED.credited_amount,
        description = COALESCE(EXCLUDED.description, public.order_favor_credits.description),
        updated_at = NOW();
  ELSE
    SELECT favor_balance
    INTO updated_balance
    FROM public.clients
    WHERE id = order_client_id;

    IF normalized_description IS NOT NULL THEN
      INSERT INTO public.order_favor_credits(order_id, credited_amount, description, updated_at)
      VALUES (p_order_id, overpayment, normalized_description, NOW())
      ON CONFLICT (order_id) DO UPDATE
      SET description = COALESCE(EXCLUDED.description, public.order_favor_credits.description),
          updated_at = NOW();
    END IF;
  END IF;

  RETURN QUERY SELECT credit_delta, COALESCE(updated_balance, 0);
END;
$$;

CREATE OR REPLACE FUNCTION public.recalculate_order_totals(p_order_id BIGINT)
RETURNS void
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  calculated_subtotal NUMERIC;
  calculated_total NUMERIC;
  calculated_paid NUMERIC;
  calculated_change NUMERIC;
BEGIN
  SELECT COALESCE(SUM(op.quantity * op.unity_price), 0)
  INTO calculated_subtotal
  FROM public.order_products op
  WHERE op."order" = p_order_id;

  SELECT sd.change_value
  INTO calculated_change
  FROM public.orders o
  LEFT JOIN public.sell_dates sd ON sd.id = o.sell_date_id
  WHERE o.id = p_order_id;

  calculated_total := calculated_subtotal * COALESCE(calculated_change, 1);

  SELECT COALESCE(SUM(p.amount), 0)
  INTO calculated_paid
  FROM public.payments p
  WHERE p."order" = p_order_id
    AND p.confirmed = TRUE;

  UPDATE public.orders
  SET subtotal = calculated_subtotal,
      total = calculated_total,
      payed = calculated_paid,
      payed_check = calculated_paid >= calculated_total
  WHERE id = p_order_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.order_products_recalculate_totals()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  affected_order_id BIGINT;
BEGIN
  affected_order_id := COALESCE(NEW."order", OLD."order");
  IF affected_order_id IS NOT NULL THEN
    PERFORM public.recalculate_order_totals(affected_order_id);
  END IF;
  RETURN COALESCE(NEW, OLD);
END;
$$;

DROP TRIGGER IF EXISTS order_products_recalculate_totals ON public.order_products;

CREATE TRIGGER order_products_recalculate_totals
AFTER INSERT OR UPDATE OF "order", quantity, unity_price
OR DELETE ON public.order_products
FOR EACH ROW
EXECUTE FUNCTION public.order_products_recalculate_totals();

CREATE OR REPLACE FUNCTION public.sync_payment_favor_trigger()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  affected_order_id BIGINT;
BEGIN
  affected_order_id := COALESCE(NEW."order", OLD."order");
  IF affected_order_id IS NOT NULL THEN
    PERFORM public.recalculate_order_payment(affected_order_id);
  END IF;
  RETURN COALESCE(NEW, OLD);
END;
$$;

DROP TRIGGER IF EXISTS payments_sync_favor ON public.payments;

CREATE TRIGGER payments_sync_favor
AFTER INSERT OR UPDATE OF "order", amount, type, confirmed
OR DELETE ON public.payments
FOR EACH ROW
EXECUTE FUNCTION public.sync_payment_favor_trigger();
