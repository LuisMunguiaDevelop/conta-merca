import type { CreateSellDateInput, SellDate, UpdateSellDateInput } from "../../core/entities/sell-date.js";
import type { SellDateRepository } from "../../core/ports/sell-date.repository.js";
import { neonPool } from "./neon.js";
type Row = { id: string | number; date: string | Date; change_value: string | number | null };
export class NeonSellDateRepository implements SellDateRepository {
  async findAll(): Promise<SellDate[]> { const r = await neonPool.query<Row>("SELECT id, date, change_value FROM public.sell_dates ORDER BY id"); return r.rows.map(r => this.mapRow(r)); }
  async findById(id: string): Promise<SellDate | null> { const r = await neonPool.query<Row>("SELECT id, date, change_value FROM public.sell_dates WHERE id = $1", [id]); return r.rows[0] ? this.mapRow(r.rows[0]) : null; }
  async insert(input: CreateSellDateInput): Promise<SellDate> {
    const r = await neonPool.query<Row>("INSERT INTO public.sell_dates (date, change_value) VALUES ($1, $2) RETURNING id, date, change_value", [input.date, input.changeValue ?? null]);
    if (!r.rows[0]) throw new Error("The sell date insert did not return a record.");
    return this.mapRow(r.rows[0]);
  }
  async update(id: string, input: UpdateSellDateInput): Promise<SellDate | null> {
    const fields: string[] = []; const values: unknown[] = [];
    if (input.date !== undefined) { values.push(input.date); fields.push(`date = $${values.length}`); }
    if (input.changeValue !== undefined) { values.push(input.changeValue); fields.push(`change_value = $${values.length}`); }
    if (fields.length === 0) return this.findById(id);
    values.push(id);
    const r = await neonPool.query<Row>(`UPDATE public.sell_dates SET ${fields.join(", ")} WHERE id = $${values.length} RETURNING id, date, change_value`, values);
    return r.rows[0] ? this.mapRow(r.rows[0]) : null;
  }
  async delete(id: string): Promise<boolean> { const r = await neonPool.query("DELETE FROM public.sell_dates WHERE id = $1", [id]); return (r.rowCount ?? 0) > 0; }
  private mapRow(row: Row): SellDate {
    return { id: String(row.id), date: row.date instanceof Date ? row.date.toISOString() : String(row.date), changeValue: row.change_value === null ? null : String(row.change_value) };
  }
}
