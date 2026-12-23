CREATE OR REPLACE FUNCTION public.recalculate_order_totals(p_order_id BIGINT)
RETURNS void
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  calculated_subtotal NUMERIC;
  calculated_total NUMERIC;
  calculated_change NUMERIC;
  effective_paid NUMERIC;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.orders WHERE id = p_order_id) THEN
    RAISE EXCEPTION 'Order % was not found.', p_order_id;
  END IF;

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

  SELECT s.effective_paid
  INTO effective_paid
  FROM public.get_order_favor_status(p_order_id) s;

  UPDATE public.orders
  SET subtotal = ROUND(calculated_subtotal, 2),
      total = ROUND(calculated_total, 2),
      payed = ROUND(effective_paid, 2),
      payed_check = ROUND(effective_paid, 2) >= ROUND(calculated_total, 2)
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

DO $$
DECLARE
  order_record RECORD;
BEGIN
  FOR order_record IN SELECT id FROM public.orders LOOP
    PERFORM public.recalculate_order_totals(order_record.id);
  END LOOP;
END;
$$;
