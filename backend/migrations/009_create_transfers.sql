CREATE TABLE IF NOT EXISTS public.transfers (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  date DATE,
  description TEXT,
  amount NUMERIC DEFAULT 0,
  charge NUMERIC DEFAULT 0,
  confirmed BOOLEAN DEFAULT FALSE,
  payment_id BIGINT,
  CONSTRAINT transfers_payment_id_fkey FOREIGN KEY (payment_id) REFERENCES public.payments(id)
);
