import { neonPool } from "../infrastructure/database/neon.js";

let clientId: string | null = null;
let sellDateId: string | null = null;
let orderId: string | null = null;

try {
  const client = await neonPool.query<{ id: string }>(
    "INSERT INTO public.clients(name, phone, favor_balance) VALUES($1, $2, 0) RETURNING id",
    [`Cliente centavos ${Date.now()}`, "555-0600"],
  );
  clientId = String(client.rows[0].id);

  const sellDate = await neonPool.query<{ id: string }>(
    "INSERT INTO public.sell_dates(date, change_value) VALUES($1, 1) RETURNING id",
    ["2026-12-22"],
  );
  sellDateId = String(sellDate.rows[0].id);

  const order = await neonPool.query<{ id: string }>(
    "INSERT INTO public.orders(client_id, sell_date_id, subtotal, total, payed, payed_check) VALUES($1, $2, 100, 100, 99.50, false) RETURNING id",
    [clientId, sellDateId],
  );
  orderId = String(order.rows[0].id);

  await neonPool.query(
    'INSERT INTO public.payments("order", amount, type, description, date, confirmed, account) VALUES($1, 99.50, $2, $3, CURRENT_DATE, true, NULL)',
    [orderId, "EFECTIVO", "Pago real"],
  );

  await neonPool.query(
    "SELECT public.set_order_paid_check($1, true)",
    [orderId],
  );

  const adjustment = await neonPool.query<{ amount: string; cents_adjustment: boolean; confirmed: boolean }>(
    'SELECT amount, cents_adjustment, confirmed FROM public.payments WHERE "order" = $1 AND cents_adjustment = true',
    [orderId],
  );
  if (
    adjustment.rows.length !== 1 ||
    Number(adjustment.rows[0].amount) !== 0.5 ||
    adjustment.rows[0].cents_adjustment !== true ||
    adjustment.rows[0].confirmed !== true
  ) {
    throw new Error("Cents adjustment payment was not created correctly.");
  }

  await neonPool.query(
    "SELECT public.set_order_paid_check($1, false)",
    [orderId],
  );

  const remaining = await neonPool.query<{ count: number }>(
    'SELECT COUNT(*)::int AS count FROM public.payments WHERE "order" = $1 AND cents_adjustment = true',
    [orderId],
  );
  if (Number(remaining.rows[0].count) !== 0) {
    throw new Error("Cents adjustment payment was not removed.");
  }

  console.log("Cents adjustment verification passed.");
} catch (error) {
  console.error(error);
  process.exitCode = 1;
} finally {
  if (orderId) {
    await neonPool.query('DELETE FROM public.payments WHERE "order" = $1', [orderId]);
    await neonPool.query("DELETE FROM public.orders WHERE id = $1", [orderId]);
  }
  if (sellDateId) await neonPool.query("DELETE FROM public.sell_dates WHERE id = $1", [sellDateId]);
  if (clientId) await neonPool.query("DELETE FROM public.clients WHERE id = $1", [clientId]);
  await neonPool.end();
}
