DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    CREATE ROLE authenticated NOLOGIN;
  END IF;
END
$$;

CREATE OR REPLACE FUNCTION public.is_authenticated()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
AS $$
  SELECT COALESCE(NULLIF(current_setting('app.authenticated_user_id', true), ''), '') <> '';
$$;

ALTER TABLE IF EXISTS public.products ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.clients ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.sell_dates ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.bank_accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.order_products ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.transfers ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.order_favor_credits ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.users ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.auth_sessions ENABLE ROW LEVEL SECURITY;

DO $$
DECLARE
  table_name TEXT;
BEGIN
  FOREACH table_name IN ARRAY ARRAY[
    'products', 'clients', 'sell_dates', 'bank_accounts', 'orders',
    'order_products', 'payments', 'transfers', 'order_favor_credits'
  ]
  LOOP
    EXECUTE format(
      'DROP POLICY IF EXISTS authenticated_access ON public.%I',
      table_name
    );
    EXECUTE format(
      'CREATE POLICY authenticated_access ON public.%I
       FOR ALL TO authenticated
       USING (public.is_authenticated())
       WITH CHECK (public.is_authenticated())',
      table_name
    );
  END LOOP;
END
$$;

DROP POLICY IF EXISTS authenticated_read_users ON public.users;
CREATE POLICY authenticated_read_users ON public.users
  FOR SELECT TO authenticated
  USING (public.is_authenticated());

DROP POLICY IF EXISTS authenticated_own_sessions ON public.auth_sessions;
CREATE POLICY authenticated_own_sessions ON public.auth_sessions
  FOR ALL TO authenticated
  USING (
    public.is_authenticated()
    AND user_id::TEXT = current_setting('app.authenticated_user_id', true)
  )
  WITH CHECK (
    public.is_authenticated()
    AND user_id::TEXT = current_setting('app.authenticated_user_id', true)
  );

REVOKE ALL ON TABLE public.users, public.auth_sessions
FROM PUBLIC;
REVOKE ALL ON TABLE public.products, public.clients, public.sell_dates,
  public.bank_accounts, public.orders, public.order_products, public.payments,
  public.transfers, public.order_favor_credits
FROM PUBLIC;

GRANT USAGE ON SCHEMA public TO authenticated;
GRANT ALL ON TABLE public.users, public.auth_sessions TO authenticated;
GRANT ALL ON TABLE public.products, public.clients, public.sell_dates,
  public.bank_accounts, public.orders, public.order_products, public.payments,
  public.transfers, public.order_favor_credits
TO authenticated;
