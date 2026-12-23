ALTER TABLE public.order_products
  ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'NORMAL';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'order_products_status_check'
      AND conrelid = 'public.order_products'::regclass
  ) THEN
    ALTER TABLE public.order_products
      ADD CONSTRAINT order_products_status_check
      CHECK (status IN ('NORMAL', 'CANCELADO', 'ACTUALIZADO'));
  END IF;
END $$;
