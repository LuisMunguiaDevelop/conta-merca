CREATE TABLE IF NOT EXISTS public.order_favor_credits (
  order_id BIGINT PRIMARY KEY REFERENCES public.orders(id) ON DELETE CASCADE,
  credited_amount NUMERIC NOT NULL DEFAULT 0,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE OR REPLACE FUNCTION public.sync_order_favor(p_order_id BIGINT)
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
BEGIN
  SELECT o.client_id,
         COALESCE(o.total, o.subtotal, 0)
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

  SELECT c.credited_amount
  INTO previous_credit
  FROM public.order_favor_credits c
  WHERE c.order_id = p_order_id
  FOR UPDATE;

  IF NOT FOUND THEN
    previous_credit := 0;
    INSERT INTO public.order_favor_credits(order_id, credited_amount)
    VALUES (p_order_id, 0);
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

    UPDATE public.order_favor_credits
    SET credited_amount = overpayment,
        updated_at = NOW()
    WHERE order_id = p_order_id;
  ELSE
    SELECT favor_balance
    INTO updated_balance
    FROM public.clients
    WHERE id = order_client_id;
  END IF;

  RETURN QUERY SELECT credit_delta, COALESCE(updated_balance, 0);
END;
$$;

DO $$
DECLARE
  order_record RECORD;
BEGIN
  FOR order_record IN
    SELECT id FROM public.orders
  LOOP
    PERFORM public.sync_order_favor(order_record.id);
  END LOOP;
END;
$$;
