import assert from "node:assert/strict";
import { FavorService } from "../core/services/favor.service.js";
import { OrderService } from "../core/services/order.service.js";
import { ClientService } from "../core/services/client.service.js";
import { PaymentService } from "../core/services/payment.service.js";
import { NeonClientRepository } from "../infrastructure/database/client.repository.js";
import { NeonFavorRepository } from "../infrastructure/database/favor.repository.js";
import { NeonOrderRepository } from "../infrastructure/database/order.repository.js";
import { NeonPaymentRepository } from "../infrastructure/database/payment.repository.js";
import { neonPool } from "../infrastructure/database/neon.js";

const favor = new FavorService(new NeonFavorRepository());
const orders = new OrderService(new NeonOrderRepository());
const clients = new ClientService(new NeonClientRepository());
const payments = new PaymentService(new NeonPaymentRepository());
const clientIds: string[] = [];

async function createClient(): Promise<string> {
  const client = await clients.insertClient({ name: `Rastreo ${Date.now()}`, phone: "555-0600", favorBalance: "0" });
  clientIds.push(client.id);
  return client.id;
}
async function createOrder(clientId: string, total: number): Promise<string> {
  const order = await orders.insertOrder({ clientId });
  await neonPool.query(
    'INSERT INTO public.order_products("order", product_name, quantity, unity_price) VALUES($1, $2, 1, $3)',
    [order.id, "Producto rastreo", total],
  );
  return order.id;
}
/** Creates a 100 MXN order overpaid by `amount`, and saves the excess as favor balance. */
async function createCredit(clientId: string, amount: number): Promise<string> {
  const id = await createOrder(clientId, 100);
  await payments.insertPayment({ order: id, amount: String(100 + amount), type: "EFECTIVO", date: "2026-12-28", confirmed: true });
  await orders.syncGeneratedFavor(id, "Pago de mas", amount);
  return id;
}
const apply = (orderId: string, amount: number) => orders.applyFavor(orderId, amount, null, "2026-12-28", null);
const balance = async (clientId: string) => Number((await clients.getClientById(clientId))!.favorBalance);
const available = async (orderId: string) => Number((await orders.getOrderById(orderId))!.favorAvailable);

try {
  // 1000 generated, 700 used: 300 left, and the origin is not credited again.
  const first = await createClient();
  const origin = await createCredit(first, 1000);
  const target = await createOrder(first, 700);
  await apply(target, 700);
  const originTrace = await favor.getOrderTrace(origin);
  assert.deepEqual([originTrace.generated, originTrace.used, originTrace.available], [1000, 700, 300]);
  assert.equal(originTrace.usedIn[0]?.orderId, target);
  assert.equal(await balance(first), 300);
  assert.equal(await available(origin), 300);
  assert.equal((await orders.getGeneratedFavorStatus(origin)).pendingAmount, 0);

  // 300 + 400 against a 600 order: oldest order is drained first.
  const second = await createClient();
  const older = await createCredit(second, 300);
  const newer = await createCredit(second, 400);
  const mixed = await createOrder(second, 600);
  const applied = await apply(mixed, 600);
  assert.deepEqual(
    (await favor.getOrderTrace(mixed)).received.map((row) => [row.sourceOrderId, row.amount]),
    [[older, 300], [newer, 300]],
  );
  assert.deepEqual([await available(older), await available(newer)], [0, 100]);

  // Deleting the applied payment returns the balance and frees both sources.
  assert.equal(await payments.deletePayment(applied.paymentId), true);
  assert.equal(await balance(second), 700);
  assert.deepEqual([await available(older), await available(newer)], [300, 400]);

  // Manual balances need a comment, are used before orders, and are locked once used.
  const third = await createClient();
  const laterOrder = await createCredit(third, 200);
  assert.throws(() => favor.addManualCredit(third, 500, " "), /description/i);
  const manual = await favor.addManualCredit(third, 500, "Saldo de Excel");
  const typo = await favor.addManualCredit(third, 50, "Error de captura");
  assert.equal(typo.clientBalance, 750);
  assert.equal((await favor.removeManualCredit(typo.creditId)).clientBalance, 700);
  const manualTarget = await createOrder(third, 600);
  await apply(manualTarget, 600);
  assert.deepEqual(
    (await favor.getOrderTrace(manualTarget)).received.map((row) => [row.manualDescription, row.sourceOrderId, row.amount]),
    [["Saldo de Excel", null, 500], [null, laterOrder, 100]],
  );
  await assert.rejects(favor.removeManualCredit(manual.creditId), /ya se usó/);
  assert.equal(await balance(third), 100);

  // Editing a client never rewrites the balance.
  await clients.updateClient(third, { name: "Rastreo editado", phone: "1" });
  assert.equal(await balance(third), 100);

  // Balance always equals the sum of what is available per source.
  for (const id of clientIds) {
    const total = (await favor.getClientSources(id)).reduce((sum, source) => sum + source.available, 0);
    assert.equal(total, await balance(id));
  }
  console.log("Favor tracking verification passed.");
} catch (error) {
  console.error(error);
  process.exitCode = 1;
} finally {
  for (const id of clientIds) {
    const own = "(SELECT id FROM public.orders WHERE client_id = $1)";
    await neonPool.query(`DELETE FROM public.payments WHERE "order" IN ${own}`, [id]);
    await neonPool.query(`DELETE FROM public.order_products WHERE "order" IN ${own}`, [id]);
    await neonPool.query("DELETE FROM public.orders WHERE client_id = $1", [id]);
    await neonPool.query("DELETE FROM public.clients WHERE id = $1", [id]);
  }
  await neonPool.end();
}
