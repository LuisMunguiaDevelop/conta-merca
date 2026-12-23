CREATE TABLE IF NOT EXISTS public.orders (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  client_id BIGINT NOT NULL,
  sell_date_id BIGINT,
  internal_number INTEGER,
  subtotal NUMERIC NOT NULL DEFAULT 0,
  total NUMERIC,
  payed NUMERIC DEFAULT 0,
  comments TEXT DEFAULT '',
  payed_check BOOLEAN DEFAULT FALSE,
  CONSTRAINT orders_client_id_fkey FOREIGN KEY (client_id) REFERENCES public.clients(id),
  CONSTRAINT orders_sell_date_id_fkey FOREIGN KEY (sell_date_id) REFERENCES public.sell_dates(id)
);
