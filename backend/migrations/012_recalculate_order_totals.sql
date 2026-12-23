WITH calculated AS (
  SELECT
    o.id,
    COALESCE(SUM(op.quantity * op.unity_price), 0)::NUMERIC AS subtotal,
    sd.change_value
  FROM public.orders o
  LEFT JOIN public.order_products op ON op."order" = o.id
  LEFT JOIN public.sell_dates sd ON sd.id = o.sell_date_id
  GROUP BY o.id, sd.change_value
)
UPDATE public.orders o
SET
  subtotal = calculated.subtotal,
  total = calculated.subtotal * COALESCE(calculated.change_value, 1)
FROM calculated
WHERE o.id = calculated.id;
