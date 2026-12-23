ALTER TABLE IF EXISTS public.migration_test ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.schema_migrations ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS authenticated_access ON public.migration_test;
CREATE POLICY authenticated_access ON public.migration_test
  FOR ALL TO authenticated
  USING (public.is_authenticated())
  WITH CHECK (public.is_authenticated());

DROP POLICY IF EXISTS authenticated_access ON public.schema_migrations;
CREATE POLICY authenticated_access ON public.schema_migrations
  FOR ALL TO authenticated
  USING (public.is_authenticated())
  WITH CHECK (public.is_authenticated());

REVOKE ALL ON TABLE public.migration_test, public.schema_migrations FROM PUBLIC;
GRANT ALL ON TABLE public.migration_test, public.schema_migrations TO authenticated;

DO $$
DECLARE
  sequence_name TEXT;
BEGIN
  FOREACH sequence_name IN ARRAY ARRAY[
    'products_id_seq', 'clients_id_seq', 'sell_dates_id_seq',
    'bank_accounts_id_seq', 'orders_id_seq', 'order_products_id_seq',
    'payments_id_seq', 'transfers_id_seq', 'order_favor_credits_id_seq',
    'users_id_seq', 'auth_sessions_id_seq', 'migration_test_id_seq'
  ]
  LOOP
    IF EXISTS (
      SELECT 1
      FROM pg_class c
      JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE c.relkind = 'S'
        AND n.nspname = 'public'
        AND c.relname = sequence_name
    ) THEN
      EXECUTE format('GRANT USAGE, SELECT ON SEQUENCE public.%I TO authenticated', sequence_name);
      EXECUTE format('REVOKE ALL ON SEQUENCE public.%I FROM PUBLIC', sequence_name);
    END IF;
  END LOOP;
END
$$;
