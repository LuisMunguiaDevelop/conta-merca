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
  order_total NUMERIC;
  product_count INTEGER;
BEGIN
  IF p_order_id IS NULL OR NOT EXISTS (
    SELECT 1 FROM public.orders WHERE id = p_order_id
  ) THEN
    RAISE EXCEPTION 'Order % was not found.', p_order_id;
  END IF;

  SELECT COALESCE(o.total, o.subtotal, 0)
  INTO order_total
  FROM public.orders o
  WHERE o.id = p_order_id;

  SELECT COUNT(*)
  INTO product_count
  FROM public.order_products op
  WHERE op."order" = p_order_id;

  IF product_count = 0 OR COALESCE(order_total, 0) <= 0 THEN
    RAISE EXCEPTION 'Payments cannot be added to an order without products or without a positive total.';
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
