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

  amount_left := GREATEST(order_total - real_paid, 0);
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

  RETURN QUERY SELECT inserted_payment_id, available_balance;
END;
$$;
