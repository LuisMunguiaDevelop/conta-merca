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
  overpayment_value NUMERIC;
  pending_value NUMERIC;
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

  effective_paid_value := GREATEST(
    ROUND(real_paid - recorded_credit + favor_applied, 2),
    0
  );
  overpayment_value := GREATEST(
    ROUND(real_paid + favor_applied - order_total - recorded_credit, 2),
    0
  );
  pending_value := GREATEST(
    ROUND(real_paid + favor_applied - order_total - recorded_credit, 2),
    0
  );

  RETURN QUERY SELECT
    overpayment_value,
    recorded_credit,
    pending_value,
    effective_paid_value,
    GREATEST(ROUND(order_total - effective_paid_value, 2), 0);
END;
$$;
