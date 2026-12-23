CREATE UNIQUE INDEX IF NOT EXISTS orders_unique_client_sell_date
ON public.orders(client_id, sell_date_id)
WHERE sell_date_id IS NOT NULL;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'order_products_quantity_non_negative'
      AND conrelid = 'public.order_products'::regclass
  ) THEN
    ALTER TABLE public.order_products
      ADD CONSTRAINT order_products_quantity_non_negative
      CHECK (quantity IS NULL OR quantity >= 0);
  END IF;
END;
$$;
