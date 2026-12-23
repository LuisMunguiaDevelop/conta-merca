CREATE TABLE IF NOT EXISTS public.order_products (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  "order" BIGINT NOT NULL,
  product_name TEXT,
  quantity INTEGER,
  unity_price NUMERIC DEFAULT 0,
  CONSTRAINT order_products_order_fkey FOREIGN KEY ("order") REFERENCES public.orders(id)
);
