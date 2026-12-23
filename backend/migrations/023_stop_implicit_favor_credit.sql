CREATE OR REPLACE FUNCTION public.sync_payment_favor_trigger()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  affected_order_id BIGINT;
BEGIN
  affected_order_id := COALESCE(NEW."order", OLD."order");
  IF affected_order_id IS NOT NULL THEN
    PERFORM public.recalculate_order_payment(affected_order_id);
  END IF;
  RETURN COALESCE(NEW, OLD);
END;
$$;

DROP TRIGGER IF EXISTS payments_sync_favor ON public.payments;

CREATE TRIGGER payments_sync_favor
AFTER INSERT OR UPDATE OF "order", amount, type, confirmed
OR DELETE ON public.payments
FOR EACH ROW
EXECUTE FUNCTION public.sync_payment_favor_trigger();

CREATE OR REPLACE FUNCTION public.sync_order_favor(
  p_order_id BIGINT,
  p_description TEXT
)
RETURNS TABLE(credited_amount NUMERIC, client_balance NUMERIC)
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  RETURN QUERY
  SELECT 0::NUMERIC, COALESCE(c.favor_balance, 0)
  FROM public.orders o
  JOIN public.clients c ON c.id = o.client_id
  WHERE o.id = p_order_id;
END;
$$;
