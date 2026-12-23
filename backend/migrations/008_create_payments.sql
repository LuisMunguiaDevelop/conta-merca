CREATE TABLE IF NOT EXISTS public.payments (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  "order" BIGINT,
  amount NUMERIC,
  type TEXT,
  description TEXT,
  date DATE,
  confirmed BOOLEAN DEFAULT FALSE,
  account BIGINT,
  CONSTRAINT payments_order_fkey FOREIGN KEY ("order") REFERENCES public.orders(id),
  CONSTRAINT payments_account_fkey FOREIGN KEY (account) REFERENCES public.bank_accounts(id)
);
