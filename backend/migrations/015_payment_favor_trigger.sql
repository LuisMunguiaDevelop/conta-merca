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
    PERFORM public.sync_order_favor(affected_order_id);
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

DO $$
DECLARE
  order_record RECORD;
BEGIN
  FOR order_record IN SELECT id FROM public.orders
  LOOP
    PERFORM public.sync_order_favor(order_record.id);
  END LOOP;
END;
$$;
