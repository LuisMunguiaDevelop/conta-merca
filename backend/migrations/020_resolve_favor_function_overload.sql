DROP FUNCTION IF EXISTS public.sync_order_favor(BIGINT, TEXT);

CREATE OR REPLACE FUNCTION public.sync_order_favor(
  p_order_id BIGINT,
  p_description TEXT DEFAULT NULL
)
RETURNS TABLE(credited_amount NUMERIC, client_balance NUMERIC)
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  RETURN QUERY
  SELECT s.credited_amount, s.client_balance
  FROM public.sync_order_favor(p_order_id, p_description, NULL) s;
END;
$$;
