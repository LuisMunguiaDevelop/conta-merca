import { neonPool } from "../infrastructure/database/neon.js";

let clientId: string | null = null;
let sellDateId: string | null = null;
let orderId: string | null = null;
let productId: string | null = null;
let paymentId: string | null = null;

try {
  const unconfirmedClient = await neonPool.query<{ id: string }>(
    "INSERT INTO public.clients(name, phone, favor_balance) VALUES($1, $2, 0) RETURNING id",
    [`Cliente pendiente ${Date.now()}`, "555-0400"],
  );
  const unconfirmedClientId = String(unconfirmedClient.rows[0].id);
  const unconfirmedSellDate = await neonPool.query<{ id: string }>(
    "INSERT INTO public.sell_dates(date, change_value) VALUES($1, 1) RETURNING id",
    ["2026-12-22"],
  );
  const unconfirmedSellDateId = String(unconfirmedSellDate.rows[0].id);
  const unconfirmedOrder = await neonPool.query<{ id: string }>(
    "INSERT INTO public.orders(client_id, sell_date_id, subtotal, total, payed, payed_check) VALUES($1, $2, 100, 100, 0, false) RETURNING id",
    [unconfirmedClientId, unconfirmedSellDateId],
  );
  const unconfirmedOrderId = String(unconfirmedOrder.rows[0].id);
  await neonPool.query(
    'INSERT INTO public.payments("order", amount, type, description, date, confirmed) VALUES($1, 150, $2, $3, $4, false)',
    [unconfirmedOrderId, "EFECTIVO", "Pago pendiente", "2026-12-22"],
  );
  const unconfirmedStatus = await neonPool.query<{ pending_amount: string }>(
    "SELECT pending_amount FROM public.get_order_favor_status($1)",
    [unconfirmedOrderId],
  );
  if (Number(unconfirmedStatus.rows[0].pending_amount) !== 50) {
    throw new Error("A pending/unconfirmed payment did not generate the 50 MXN favor excess.");
  }
  await neonPool.query("DELETE FROM public.payments WHERE \"order\" = $1", [unconfirmedOrderId]);
  await neonPool.query("DELETE FROM public.orders WHERE id = $1", [unconfirmedOrderId]);
  await neonPool.query("DELETE FROM public.sell_dates WHERE id = $1", [unconfirmedSellDateId]);
  await neonPool.query("DELETE FROM public.clients WHERE id = $1", [unconfirmedClientId]);

  const client = await neonPool.query<{ id: string }>(
    "INSERT INTO public.clients(name, phone, favor_balance) VALUES($1, $2, 0) RETURNING id",
    [`Cliente saldo ${Date.now()}`, "555-0200"],
  );
  clientId = String(client.rows[0].id);

  const sellDate = await neonPool.query<{ id: string }>(
    "INSERT INTO public.sell_dates(date, change_value) VALUES($1, 1) RETURNING id",
    ["2026-12-22"],
  );
  sellDateId = String(sellDate.rows[0].id);

  const order = await neonPool.query<{ id: string }>(
    "INSERT INTO public.orders(client_id, sell_date_id, subtotal, total, payed, payed_check) VALUES($1, $2, 100, 100, 0, false) RETURNING id",
    [clientId, sellDateId],
  );
  orderId = String(order.rows[0].id);

  const product = await neonPool.query<{ id: string }>(
    'INSERT INTO public.order_products("order", product_name, quantity, unity_price) VALUES($1, $2, 2, 50) RETURNING id',
    [orderId, "Producto prueba"],
  );
  productId = String(product.rows[0].id);

  await neonPool.query(
    'INSERT INTO public.payments("order", amount, type, description, date, confirmed) VALUES($1, 150, $2, $3, $4, true)',
    [orderId, "EFECTIVO", "Pago inicial", "2026-12-22"],
  );

  const beforeCredit = await neonPool.query<{ favor_balance: string }>(
    "SELECT favor_balance FROM public.clients WHERE id = $1",
    [clientId],
  );
  if (Number(beforeCredit.rows[0].favor_balance) !== 0) {
    throw new Error("Overpayments must not be credited automatically.");
  }

  const credited = await neonPool.query<{ credited_amount: string; client_balance: string }>(
    "SELECT credited_amount, client_balance FROM public.sync_order_favor($1, $2, $3)",
    [orderId, "Pago de mas", 50],
  );
  if (Number(credited.rows[0].credited_amount) !== 50 || Number(credited.rows[0].client_balance) !== 50) {
    throw new Error("Explicit overpayment credit did not return the expected amount.");
  }

  const statusAfterCredit = await neonPool.query<{ pending_amount: string }>(
    "SELECT pending_amount FROM public.get_order_favor_status($1)",
    [orderId],
  );
  if (Number(statusAfterCredit.rows[0].pending_amount) !== 0) {
    throw new Error("The favor status remained pending after crediting.");
  }

  await neonPool.query(
    'UPDATE public.order_products SET quantity = 1, unity_price = 50 WHERE id = $1',
    [productId],
  );

  const totals = await neonPool.query<{ subtotal: string; total: string }>(
    "SELECT subtotal, total FROM public.orders WHERE id = $1",
    [orderId],
  );
  if (Number(totals.rows[0].subtotal) !== 50 || Number(totals.rows[0].total) !== 50) {
    throw new Error("Product reduction did not recalculate order totals.");
  }

  const creditAfterReduction = await neonPool.query<{ credited_amount: string; client_balance: string }>(
    "SELECT credited_amount, client_balance FROM public.sync_order_favor($1, $2, $3)",
    [orderId, "Falto mercancia", 50],
  );
  if (Number(creditAfterReduction.rows[0].credited_amount) !== 50 || Number(creditAfterReduction.rows[0].client_balance) !== 100) {
    throw new Error("Product reduction did not create the additional favor credit.");
  }

  await neonPool.query(
    'UPDATE public.order_products SET quantity = 2, unity_price = 50 WHERE id = $1',
    [productId],
  );

  const restoredStatus = await neonPool.query<{ pending_amount: string }>(
    "SELECT pending_amount FROM public.get_order_favor_status($1)",
    [orderId],
  );
  if (Number(restoredStatus.rows[0].pending_amount) !== 0) {
    throw new Error("Restoring a product should leave no pending generated credit.");
  }
  const restoredDue = await neonPool.query<{ effective_paid: string; amount_due: string }>(
    "SELECT effective_paid, amount_due FROM public.get_order_favor_status($1)",
    [orderId],
  );
  if (Number(restoredDue.rows[0].effective_paid) !== 50 || Number(restoredDue.rows[0].amount_due) !== 50) {
    throw new Error("Restoring products did not reconcile the effective paid amount.");
  }

  const shiftedClient = await neonPool.query<{ id: string }>(
    "INSERT INTO public.clients(name, phone, favor_balance) VALUES($1, $2, 200) RETURNING id",
    [`Cliente ajuste ${Date.now()}`, "555-0500"],
  );
  const shiftedClientId = String(shiftedClient.rows[0].id);
  const shiftedSellDate = await neonPool.query<{ id: string }>(
    "INSERT INTO public.sell_dates(date, change_value) VALUES($1, 1) RETURNING id",
    ["2026-12-22"],
  );
  const shiftedSellDateId = String(shiftedSellDate.rows[0].id);
  const shiftedOrder = await neonPool.query<{ id: string }>(
    "INSERT INTO public.orders(client_id, sell_date_id, subtotal, total, payed, payed_check) VALUES($1, $2, 0, 0, -200, false) RETURNING id",
    [shiftedClientId, shiftedSellDateId],
  );
  const shiftedOrderId = String(shiftedOrder.rows[0].id);
  await neonPool.query(
    "INSERT INTO public.order_favor_credits(order_id, credited_amount, description, updated_at) VALUES($1, 200, $2, NOW())",
    [shiftedOrderId, "Saldo previo"],
  );
  await neonPool.query(
    'INSERT INTO public.order_products("order", product_name, quantity, unity_price) VALUES($1, $2, 2, 100)',
    [shiftedOrderId, "Producto ajustado"],
  );
  const shiftedStatus = await neonPool.query<{ effective_paid: string; amount_due: string; pending_amount: string }>(
    "SELECT effective_paid, amount_due, pending_amount FROM public.get_order_favor_status($1)",
    [shiftedOrderId],
  );
  if (
    Number(shiftedStatus.rows[0].effective_paid) !== 0 ||
    Number(shiftedStatus.rows[0].amount_due) !== 200 ||
    Number(shiftedStatus.rows[0].pending_amount) !== 0
  ) {
    throw new Error("A remaining-zero adjusted order was inferred as paid instead of owing 200 MXN.");
  }

  await neonPool.query("DELETE FROM public.order_favor_credits WHERE order_id = $1", [shiftedOrderId]);
  await neonPool.query("DELETE FROM public.order_products WHERE \"order\" = $1", [shiftedOrderId]);
  await neonPool.query("DELETE FROM public.orders WHERE id = $1", [shiftedOrderId]);
  await neonPool.query("DELETE FROM public.sell_dates WHERE id = $1", [shiftedSellDateId]);
  await neonPool.query("DELETE FROM public.clients WHERE id = $1", [shiftedClientId]);

  const appliedClient = await neonPool.query<{ id: string }>(
    "INSERT INTO public.clients(name, phone, favor_balance) VALUES($1, $2, 200) RETURNING id",
    [`Cliente aplicado ${Date.now()}`, "555-0300"],
  );
  const appliedClientId = String(appliedClient.rows[0].id);
  const appliedSellDate = await neonPool.query<{ id: string }>(
    "INSERT INTO public.sell_dates(date, change_value) VALUES($1, 1) RETURNING id",
    ["2026-12-22"],
  );
  const appliedSellDateId = String(appliedSellDate.rows[0].id);
  const appliedOrder = await neonPool.query<{ id: string }>(
    "INSERT INTO public.orders(client_id, sell_date_id, subtotal, total, payed, payed_check) VALUES($1, $2, 200, 200, 0, false) RETURNING id",
    [appliedClientId, appliedSellDateId],
  );
  const appliedOrderId = String(appliedOrder.rows[0].id);
  await neonPool.query(
    'INSERT INTO public.order_products("order", product_name, quantity, unity_price) VALUES($1, $2, 2, 100)',
    [appliedOrderId, "Producto aplicado"],
  );
  await neonPool.query(
    "SELECT * FROM public.apply_order_favor($1, 200, 'Aplicar saldo', '2026-12-22'::date, NULL)",
    [appliedOrderId],
  );
  await neonPool.query(
    'UPDATE public.order_products SET quantity = 0, unity_price = 100 WHERE "order" = $1',
    [appliedOrderId],
  );
  const appliedStatus = await neonPool.query<{ pending_amount: string }>(
    "SELECT pending_amount FROM public.get_order_favor_status($1)",
    [appliedOrderId],
  );
  if (Number(appliedStatus.rows[0].pending_amount) !== 200) {
    throw new Error("Reducing a favor-applied order did not generate a 200 MXN pending credit.");
  }

  await neonPool.query("DELETE FROM public.payments WHERE \"order\" = $1", [appliedOrderId]);
  await neonPool.query("DELETE FROM public.order_favor_credits WHERE order_id = $1", [appliedOrderId]);
  await neonPool.query("DELETE FROM public.order_products WHERE \"order\" = $1", [appliedOrderId]);
  await neonPool.query("DELETE FROM public.orders WHERE id = $1", [appliedOrderId]);
  await neonPool.query("DELETE FROM public.sell_dates WHERE id = $1", [appliedSellDateId]);
  await neonPool.query("DELETE FROM public.clients WHERE id = $1", [appliedClientId]);

  console.log("Favor balance and product reduction verification passed.");
} catch (error) {
  console.error(error);
  process.exitCode = 1;
} finally {
  if (paymentId) await neonPool.query("DELETE FROM public.payments WHERE id = $1", [paymentId]);
  if (orderId) await neonPool.query("DELETE FROM public.payments WHERE \"order\" = $1", [orderId]);
  if (productId) await neonPool.query("DELETE FROM public.order_products WHERE id = $1", [productId]);
  if (orderId) await neonPool.query("DELETE FROM public.orders WHERE id = $1", [orderId]);
  if (sellDateId) await neonPool.query("DELETE FROM public.sell_dates WHERE id = $1", [sellDateId]);
  if (clientId) await neonPool.query("DELETE FROM public.clients WHERE id = $1", [clientId]);
  await neonPool.end();
}
