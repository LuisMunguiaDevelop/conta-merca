import type { FavorSource, OrderFavorTrace } from "../../core/entities/favor.js";
import type { FavorRepository } from "../../core/ports/favor.repository.js";
import { neonPool } from "./neon.js";

type Id = string | number;
type Numeric = string | number;
type SourceRow = {
  source_order_id: Id | null; source_manual_id: Id | null; internal_number: number | null;
  sell_date: string | null; description: string | null;
  generated: Numeric; used: Numeric; available: Numeric;
};
type AllocationRow = {
  payment_id: Id; amount: Numeric; payment_date: string | null; is_backfill: boolean;
  order_id: Id | null; internal_number: number | null; sell_date: string | null;
};

const toId = (id: Id | null) => (id === null ? null : String(id));
const mapAllocation = (row: AllocationRow) => ({
  paymentId: String(row.payment_id),
  amount: Number(row.amount),
  date: row.payment_date,
  isBackfill: row.is_backfill,
});

export class NeonFavorRepository implements FavorRepository {
  async findClientSources(clientId: string): Promise<FavorSource[]> {
    const result = await neonPool.query<SourceRow>(
      `SELECT s.source_order_id, s.source_manual_id, o.internal_number, to_char(sd.date, 'YYYY-MM-DD') AS sell_date,
              s.description, s.generated, s.used, s.available
       FROM public.get_client_favor_sources($1) s
       LEFT JOIN public.orders o ON o.id = s.source_order_id
       LEFT JOIN public.sell_dates sd ON sd.id = o.sell_date_id
       ORDER BY (s.source_manual_id IS NULL), s.source_manual_id, s.source_order_id`,
      [clientId],
    );
    return result.rows.map((row) => ({
      sourceOrderId: toId(row.source_order_id),
      manualCreditId: toId(row.source_manual_id),
      internalNumber: row.internal_number,
      sellDate: row.sell_date,
      description: row.description,
      generated: Number(row.generated),
      used: Number(row.used),
      available: Number(row.available),
    }));
  }

  async addManualCredit(clientId: string, amount: number, description: string): Promise<{ creditId: string; clientBalance: number }> {
    const result = await neonPool.query<{ credit_id: Id; client_balance: Numeric }>(
      "SELECT credit_id, client_balance FROM public.add_manual_favor_credit($1, $2, $3)",
      [clientId, amount, description],
    );
    const row = result.rows[0];
    if (!row) throw new Error("The favor balance could not be added.");
    return { creditId: String(row.credit_id), clientBalance: Number(row.client_balance) };
  }

  async removeManualCredit(creditId: string): Promise<{ clientBalance: number }> {
    const result = await neonPool.query<{ client_balance: Numeric }>(
      "SELECT public.remove_manual_favor_credit($1) AS client_balance",
      [creditId],
    );
    const row = result.rows[0];
    if (!row) throw new Error("The favor balance could not be removed.");
    return { clientBalance: Number(row.client_balance) };
  }

  async getOrderTrace(orderId: string): Promise<OrderFavorTrace> {
    const [credit, received, usedIn] = await Promise.all([
      neonPool.query<{ credited_amount: Numeric }>(
        "SELECT credited_amount FROM public.order_favor_credits WHERE order_id = $1",
        [orderId],
      ),
      neonPool.query<AllocationRow & { manual_description: string | null }>(
        `SELECT a.payment_id, a.amount, p.date::text AS payment_date, a.is_backfill,
                a.source_order_id AS order_id, o.internal_number, to_char(sd.date, 'YYYY-MM-DD') AS sell_date,
                m.description AS manual_description
         FROM public.order_favor_allocations a
         JOIN public.payments p ON p.id = a.payment_id
         LEFT JOIN public.orders o ON o.id = a.source_order_id
         LEFT JOIN public.sell_dates sd ON sd.id = o.sell_date_id
         LEFT JOIN public.manual_favor_credits m ON m.id = a.source_manual_id
         WHERE p."order" = $1
         ORDER BY a.id`,
        [orderId],
      ),
      neonPool.query<AllocationRow>(
        `SELECT a.payment_id, a.amount, p.date::text AS payment_date, a.is_backfill,
                o.id AS order_id, o.internal_number, to_char(sd.date, 'YYYY-MM-DD') AS sell_date
         FROM public.order_favor_allocations a
         JOIN public.payments p ON p.id = a.payment_id
         JOIN public.orders o ON o.id = p."order"
         LEFT JOIN public.sell_dates sd ON sd.id = o.sell_date_id
         WHERE a.source_order_id = $1
         ORDER BY a.id`,
        [orderId],
      ),
    ]);
    const generated = Number(credit.rows[0]?.credited_amount ?? 0);
    const used = Math.round(usedIn.rows.reduce((sum, row) => sum + Number(row.amount), 0) * 100) / 100;
    return {
      generated,
      used,
      available: Math.round((generated - used) * 100) / 100,
      received: received.rows.map((row) => ({
        ...mapAllocation(row),
        sourceOrderId: toId(row.order_id),
        internalNumber: row.internal_number,
        sellDate: row.sell_date,
        manualDescription: row.manual_description,
      })),
      usedIn: usedIn.rows.map((row) => ({
        ...mapAllocation(row),
        orderId: String(row.order_id),
        internalNumber: row.internal_number,
        sellDate: row.sell_date,
      })),
    };
  }
}
