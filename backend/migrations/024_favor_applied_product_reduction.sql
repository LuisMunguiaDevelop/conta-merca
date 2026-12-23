CREATE OR REPLACE FUNCTION public.get_order_favor_status(p_order_id BIGINT)
RETURNS TABLE(overpayment NUMERIC, credited_amount NUMERIC, pending_amount NUMERIC)
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  order_total NUMERIC;
  paid_amount NUMERIC;
  recorded_credit NUMERIC;
BEGIN
  SELECT COALESCE(o.total, o.subtotal, 0)
  INTO order_total
  FROM public.orders o
  WHERE o.id = p_order_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Order % was not found.', p_order_id;
  END IF;

  SELECT COALESCE(SUM(p.amount), 0)
  INTO paid_amount
  FROM public.payments p
  WHERE p."order" = p_order_id
    AND p.confirmed = TRUE;

  overpayment := GREATEST(ROUND(paid_amount - order_total, 2), 0);

  SELECT COALESCE(c.credited_amount, 0)
  INTO recorded_credit
  FROM public.order_favor_credits c
  WHERE c.order_id = p_order_id;

  IF NOT FOUND THEN
    recorded_credit := 0;
  END IF;

  RETURN QUERY SELECT
    overpayment,
    recorded_credit,
    GREATEST(ROUND(overpayment - recorded_credit, 2), 0);
END;
$$;

CREATE OR REPLACE FUNCTION public.sync_order_favor(
  p_order_id BIGINT,
  p_description TEXT,
  p_requested_amount NUMERIC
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
  target_credit NUMERIC;
  credit_delta NUMERIC;
  updated_balance NUMERIC;
  requested_amount NUMERIC;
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
    AND p.confirmed = TRUE;

  overpayment := GREATEST(ROUND(paid_amount - order_total, 2), 0);

  SELECT COALESCE(c.credited_amount, 0)
  INTO previous_credit
  FROM public.order_favor_credits c
  WHERE c.order_id = p_order_id
  FOR UPDATE;

  IF NOT FOUND THEN
    previous_credit := 0;
  END IF;

  requested_amount := GREATEST(ROUND(COALESCE(p_requested_amount, overpayment), 2), 0);
  target_credit := GREATEST(previous_credit, overpayment);
  target_credit := LEAST(
    GREATEST(target_credit, previous_credit + requested_amount),
    GREATEST(overpayment, previous_credit)
  );
  credit_delta := GREATEST(ROUND(target_credit - previous_credit, 2), 0);

  IF credit_delta > 0 THEN
    UPDATE public.clients
    SET favor_balance = ROUND(COALESCE(favor_balance, 0) + credit_delta, 2)
    WHERE id = order_client_id
    RETURNING favor_balance INTO updated_balance;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Client % was not found.', order_client_id;
    END IF;
  ELSE
    SELECT favor_balance
    INTO updated_balance
    FROM public.clients
    WHERE id = order_client_id;
  END IF;

  INSERT INTO public.order_favor_credits(order_id, credited_amount, description, updated_at)
  VALUES (
    p_order_id,
    target_credit,
    NULLIF(BTRIM(COALESCE(p_description, '')), ''),
    NOW()
  )
  ON CONFLICT (order_id) DO UPDATE
  SET credited_amount = EXCLUDED.credited_amount,
      description = COALESCE(EXCLUDED.description, public.order_favor_credits.description),
      updated_at = NOW();

  RETURN QUERY SELECT credit_delta, COALESCE(updated_balance, 0);
END;
$$;
