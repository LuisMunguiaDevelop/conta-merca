CREATE TABLE IF NOT EXISTS public.migration_test (
  id SMALLINT PRIMARY KEY,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO public.migration_test (id)
VALUES (1)
ON CONFLICT (id) DO NOTHING;
