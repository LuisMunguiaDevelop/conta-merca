-- These triggers were created outside the migrations. They ran after the current ones and
-- overwrote total with the USD subtotal, and payed with a sum that ignored favor credits.
DROP TRIGGER IF EXISTS trg_update_order_total ON public.order_products;
DROP TRIGGER IF EXISTS trg_update_order_payed ON public.payments;
DROP FUNCTION IF EXISTS public.update_order_total();
DROP FUNCTION IF EXISTS public.update_order_payed();

-- Same as migration 033, except that it locks the order and rejects a missing exchange rate.
CREATE OR REPLACE FUNCTION public.recalculate_order_totals(p_order_id BIGINT)
RETURNS void
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  calculated_subtotal NUMERIC;
  calculated_total NUMERIC;
  calculated_change NUMERIC;
  order_sell_date_id BIGINT;
  effective_paid NUMERIC;
BEGIN
  -- Products of one order can be saved at the same time. Without the lock, each save
  -- would miss the products of the others.
  SELECT o.sell_date_id
  INTO order_sell_date_id
  FROM public.orders o
  WHERE o.id = p_order_id
  FOR NO KEY UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Order % was not found.', p_order_id;
  END IF;

  SELECT COALESCE(SUM(op.quantity * op.unity_price), 0)
  INTO calculated_subtotal
  FROM public.order_products op
  WHERE op."order" = p_order_id;

  IF order_sell_date_id IS NULL THEN
    -- An order without a sell date has no exchange rate to apply.
    calculated_change := 1;
  ELSE
    SELECT sd.change_value
    INTO calculated_change
    FROM public.sell_dates sd
    WHERE sd.id = order_sell_date_id;

    IF calculated_change IS NULL AND calculated_subtotal <> 0 THEN
      RAISE EXCEPTION 'La fecha de venta % no tiene tipo de cambio; no se puede calcular el total del pedido %.',
        order_sell_date_id, p_order_id;
    END IF;
  END IF;

  -- The rate can only be missing here when the subtotal is 0.
  calculated_total := calculated_subtotal * COALESCE(calculated_change, 0);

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

-- Repair the values the old triggers left behind.
DO $$
DECLARE
  order_record RECORD;
BEGIN
  FOR order_record IN SELECT id FROM public.orders ORDER BY id LOOP
    PERFORM public.recalculate_order_totals(order_record.id);
  END LOOP;
END;
$$;
