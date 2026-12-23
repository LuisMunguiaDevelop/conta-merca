import { OrderService } from "../core/services/order.service.js";
import { NeonOrderRepository } from "../infrastructure/database/order.repository.js";
import { neonPool } from "../infrastructure/database/neon.js";
const service = new OrderService(new NeonOrderRepository()); let orderId:string|null=null;let clientId:string|null=null;
try {
  const client = await neonPool.query<{ id: string }>(
    "INSERT INTO public.clients(name,phone,favor_balance) VALUES($1,$2,$3) RETURNING id",
    [`Cliente temporal ${Date.now()}`, "555-0000", "0"],
  );
  clientId = String(client.rows[0]?.id);
  if (!clientId) throw new Error("Could not create temporary client.");
  const inserted = await service.insertOrder({
    clientId,
    subtotal: "100.00",
    payed: "20.00",
    comments: "Temporal",
    payedCheck: false,
  });
  orderId = inserted.id;
  const updated = await service.updateOrder(orderId, {
    payed: "50.00",
    payedCheck: true,
    comments: "Temporal actualizado",
  });
  if (!updated || updated.payed !== "50.00" || !updated.payedCheck) {
    throw new Error("Order update verification failed.");
  }
  if (!await service.deleteOrder(orderId)) throw new Error("Order delete failed.");
  orderId = null;
  if (await service.getOrderById(inserted.id) !== null) throw new Error("Order still exists.");
  console.log("Order CRUD temporary records removed.");
} catch (error) {
  console.error(error);
  process.exitCode = 1;
} finally {
  if (orderId) await neonPool.query("DELETE FROM public.orders WHERE id=$1", [orderId]);
  if (clientId) await neonPool.query("DELETE FROM public.clients WHERE id=$1", [clientId]);
  await neonPool.end();
}
