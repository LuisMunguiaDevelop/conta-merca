ALTER TABLE public.payments
ADD COLUMN IF NOT EXISTS cents_adjustment BOOLEAN NOT NULL DEFAULT FALSE;

CREATE OR REPLACE FUNCTION public.set_order_paid_check(
  p_order_id BIGINT,
  p_payed_check BOOLEAN
)
RETURNS void
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  order_total NUMERIC;
  effective_paid NUMERIC;
  missing_amount NUMERIC;
  adjustment_id BIGINT;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.orders WHERE id = p_order_id) THEN
    RAISE EXCEPTION 'Order % was not found.', p_order_id;
  END IF;

  IF COALESCE(p_payed_check, FALSE) THEN
    SELECT s.effective_paid
    INTO effective_paid
    FROM public.get_order_favor_status(p_order_id) s;

    SELECT COALESCE(o.total, o.subtotal, 0)
    INTO order_total
    FROM public.orders o
    WHERE o.id = p_order_id;

    missing_amount := GREATEST(
      ROUND(order_total - effective_paid, 2),
      0
    );

    IF missing_amount > 0 THEN
      SELECT id
      INTO adjustment_id
      FROM public.payments
      WHERE "order" = p_order_id
        AND cents_adjustment = TRUE
      LIMIT 1
      FOR UPDATE;

      IF adjustment_id IS NULL THEN
        SELECT public.add_payment(
          p_order_id,
          missing_amount,
          'AJUSTE DE CENTAVOS',
          'Ajuste por diferencia de centavos',
          CURRENT_DATE,
          TRUE,
          NULL
        ) INTO adjustment_id;

        UPDATE public.payments
        SET cents_adjustment = TRUE
        WHERE id = adjustment_id;
      ELSE
        UPDATE public.payments
        SET amount = missing_amount,
            confirmed = TRUE,
            type = 'AJUSTE DE CENTAVOS',
            description = 'Ajuste por diferencia de centavos',
            cents_adjustment = TRUE
        WHERE id = adjustment_id;
        PERFORM public.recalculate_order_payment(p_order_id);
      END IF;
    ELSE
      DELETE FROM public.payments
      WHERE "order" = p_order_id
        AND cents_adjustment = TRUE;
      PERFORM public.recalculate_order_payment(p_order_id);
    END IF;

    UPDATE public.orders
    SET payed_check = TRUE
    WHERE id = p_order_id;
  ELSE
    DELETE FROM public.payments
    WHERE "order" = p_order_id
      AND cents_adjustment = TRUE;
    PERFORM public.recalculate_order_payment(p_order_id);

    UPDATE public.orders
    SET payed_check = FALSE
    WHERE id = p_order_id;
  END IF;
END;
$$;
