import type { CreateOrderInput, Order, UpdateOrderInput } from "../../core/entities/order.js";
import type { OrderRepository } from "../../core/ports/order.repository.js";
import { neonPool } from "./neon.js";
type Row = { id: string | number; client_id: string; sell_date_id: string | number | null; internal_number: number | null; subtotal: string | number; total: string | number | null; payed: string | number | null; comments: string | null; payed_check: boolean | null; favor_credited?: string | number; favor_available?: string | number };
const select = `SELECT id, client_id, sell_date_id, internal_number, subtotal, total, payed, comments, payed_check,
  COALESCE(f.credited_amount, 0) AS favor_credited,
  COALESCE(f.credited_amount, 0) - COALESCE(u.amount, 0) AS favor_available
  FROM public.orders
  LEFT JOIN public.order_favor_credits f ON f.order_id = orders.id
  LEFT JOIN (SELECT source_order_id, SUM(amount) AS amount FROM public.order_favor_allocations GROUP BY source_order_id) u
    ON u.source_order_id = orders.id`;
export class NeonOrderRepository implements OrderRepository {
  async findAll(): Promise<Order[]> { const r = await neonPool.query<Row>(`${select} ORDER BY id`); return r.rows.map(row => this.mapRow(row)); }
  async findById(id: string): Promise<Order | null> { const r = await neonPool.query<Row>(`${select} WHERE id = $1`, [id]); return r.rows[0] ? this.mapRow(r.rows[0]) : null; }
  async syncGeneratedFavor(id: string, description: string | null, requestedAmount: number): Promise<{ creditedAmount: number; clientBalance: number }> {
    const r = await neonPool.query<{ credited_amount: string | number; client_balance: string | number }>(
      "SELECT credited_amount, client_balance FROM public.sync_order_favor($1, $2, $3)",
      [id, description, requestedAmount],
    );
    const row = r.rows[0];
    if (!row) throw new Error("The favor balance could not be synchronized.");
    return {
      creditedAmount: Number(row.credited_amount),
      clientBalance: Number(row.client_balance),
    };
  }
  async getGeneratedFavorStatus(id: string): Promise<{ overpayment: number; creditedAmount: number; pendingAmount: number; effectivePaid: number; amountDue: number }> {
    const r = await neonPool.query<{ overpayment: string | number; credited_amount: string | number; pending_amount: string | number; effective_paid: string | number; amount_due: string | number }>(
      "SELECT overpayment, credited_amount, pending_amount, effective_paid, amount_due FROM public.get_order_favor_status($1)",
      [id],
    );
    const row = r.rows[0];
    if (!row) throw new Error("The favor balance status could not be loaded.");
    return {
      overpayment: Number(row.overpayment),
      creditedAmount: Number(row.credited_amount),
      pendingAmount: Number(row.pending_amount),
      effectivePaid: Number(row.effective_paid),
      amountDue: Number(row.amount_due),
    };
  }
  async applyFavor(id: string, amount: number, description: string | null, date: string, accountId: string | null): Promise<{ paymentId: string; clientBalance: number }> {
    const r = await neonPool.query<{ payment_id: string | number; client_balance: string | number }>(
      "SELECT payment_id, client_balance FROM public.apply_order_favor($1, $2, $3, $4::date, $5)",
      [id, amount, description, date, accountId],
    );
    const row = r.rows[0];
    if (!row) throw new Error("The favor balance could not be applied.");
    return { paymentId: String(row.payment_id), clientBalance: Number(row.client_balance) };
  }
  async insert(input: CreateOrderInput): Promise<Order> {
    if (input.sellDateId) {
      const duplicate = await neonPool.query<{ id: string | number }>(
        'SELECT id FROM public.orders WHERE client_id = $1 AND sell_date_id = $2 LIMIT 1',
        [input.clientId, input.sellDateId],
      );
      if (duplicate.rows[0]) {
        throw new Error("This client already has an order for this sell date.");
      }
    }
    const r = await neonPool.query<Row>(
      `INSERT INTO public.orders
       (client_id, sell_date_id, internal_number, subtotal, total, payed, comments, payed_check)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
       RETURNING id, client_id, sell_date_id, internal_number, subtotal, total, payed, comments, payed_check`,
      [input.clientId, input.sellDateId ?? null, input.internalNumber ?? null, input.subtotal ?? "0", input.total ?? null, input.payed ?? "0", input.comments ?? "", input.payedCheck ?? false],
    );
    if (!r.rows[0]) throw new Error("The order insert did not return a record.");
    return this.mapRow(r.rows[0]);
  }
  async update(id: string, input: UpdateOrderInput): Promise<Order | null> {
    if (input.payedCheck !== undefined) {
      await neonPool.query("SELECT public.set_order_paid_check($1, $2)", [id, input.payedCheck]);
    }
    if (input.subtotal !== undefined || input.total !== undefined) {
      await neonPool.query("SELECT public.recalculate_order_totals($1)", [id]);
    }
    const fields: string[] = []; const values: unknown[] = [];
    const map: Record<string, string> = { clientId:"client_id", sellDateId:"sell_date_id", internalNumber:"internal_number", subtotal:"subtotal", total:"total", payed:"payed", comments:"comments", payedCheck:"payed_check" };
    for (const [key, column] of Object.entries(map)) {
      if (key === "subtotal" || key === "total") continue;
      if ((input as Record<string, unknown>)[key] !== undefined) {
        values.push((input as Record<string, unknown>)[key]);
        fields.push(`${column} = $${values.length}`);
      }
    }
    if (!fields.length) return this.findById(id);
    values.push(id);
    const r = await neonPool.query<Row>(`UPDATE public.orders SET ${fields.join(", ")} WHERE id = $${values.length} RETURNING id, client_id, sell_date_id, internal_number, subtotal, total, payed, comments, payed_check`, values);
    return r.rows[0] ? this.findById(id) : null;
  }
  async delete(id: string): Promise<boolean> { const r = await neonPool.query("DELETE FROM public.orders WHERE id = $1", [id]); return (r.rowCount ?? 0) > 0; }
  private mapRow(row: Row): Order { return { id:String(row.id), clientId:String(row.client_id), sellDateId:row.sell_date_id === null ? null : String(row.sell_date_id), internalNumber:row.internal_number, subtotal:String(row.subtotal), total:row.total === null ? null : String(row.total), payed:row.payed === null ? "0" : String(row.payed), comments:row.comments ?? "", payedCheck:row.payed_check ?? false, favorCredited:String(row.favor_credited ?? "0"), favorAvailable:String(row.favor_available ?? "0") }; }
}
