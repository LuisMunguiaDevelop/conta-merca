DO $$
BEGIN
  IF to_regclass('public.products') IS NULL AND to_regclass('public.productos') IS NOT NULL THEN
    ALTER TABLE public.productos RENAME TO products;
  END IF;
END $$;
