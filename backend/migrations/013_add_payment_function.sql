CREATE OR REPLACE FUNCTION public.recalculate_order_payment(p_order_id BIGINT)
RETURNS void
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  paid_amount NUMERIC;
  order_total NUMERIC;
BEGIN
  SELECT COALESCE(SUM(amount), 0)
  INTO paid_amount
  FROM public.payments
  WHERE "order" = p_order_id
    AND confirmed = TRUE;

  SELECT COALESCE(total, subtotal, 0)
  INTO order_total
  FROM public.orders
  WHERE id = p_order_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Order % was not found.', p_order_id;
  END IF;

  UPDATE public.orders
  SET payed = paid_amount,
      payed_check = paid_amount >= order_total
  WHERE id = p_order_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.add_payment(
  p_order_id BIGINT,
  p_amount NUMERIC,
  p_type TEXT,
  p_description TEXT,
  p_date DATE,
  p_confirmed BOOLEAN,
  p_account_id BIGINT
)
RETURNS BIGINT
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  payment_id BIGINT;
BEGIN
  IF p_order_id IS NULL OR NOT EXISTS (
    SELECT 1 FROM public.orders WHERE id = p_order_id
  ) THEN
    RAISE EXCEPTION 'Order % was not found.', p_order_id;
  END IF;

  IF p_amount IS NULL OR p_amount <= 0 THEN
    RAISE EXCEPTION 'Payment amount must be greater than zero.';
  END IF;

  IF p_account_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.bank_accounts WHERE id = p_account_id
  ) THEN
    RAISE EXCEPTION 'Bank account % was not found.', p_account_id;
  END IF;

  INSERT INTO public.payments(
    "order", amount, type, description, date, confirmed, account
  )
  VALUES (
    p_order_id, p_amount, p_type, p_description, p_date,
    COALESCE(p_confirmed, FALSE), p_account_id
  )
  RETURNING id INTO payment_id;

  PERFORM public.recalculate_order_payment(p_order_id);
  RETURN payment_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.confirm_payment(p_payment_id BIGINT)
RETURNS void
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  order_id BIGINT;
BEGIN
  SELECT "order"
  INTO order_id
  FROM public.payments
  WHERE id = p_payment_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Payment % was not found.', p_payment_id;
  END IF;

  UPDATE public.payments
  SET confirmed = TRUE
  WHERE id = p_payment_id;

  IF order_id IS NOT NULL THEN
    PERFORM public.recalculate_order_payment(order_id);
  END IF;
END;
$$;
