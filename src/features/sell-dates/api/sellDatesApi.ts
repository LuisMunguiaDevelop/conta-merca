import { backendRequest, fromApiRecord, toApiRecord } from "../../../lib/backend";
import type { SellDate } from "../types";

function normalizeSellDate(record: Record<string, unknown>): SellDate {
  const sellDate = fromApiRecord<Omit<SellDate, "change_value"> & {
    change_value: unknown;
  }>(record);
  const rawChangeValue = sellDate.change_value;
  const changeValue =
    rawChangeValue === null || rawChangeValue === undefined
      ? null
      : typeof rawChangeValue === "number"
        ? rawChangeValue
        : Number(rawChangeValue);

  return {
    ...sellDate,
    change_value:
      changeValue !== null && Number.isFinite(changeValue) ? changeValue : null,
  };
}

export async function getSellDates(): Promise<SellDate[]> {
  const rows = await backendRequest<Record<string, unknown>[]>("/api/sell-dates");
  return rows.map(normalizeSellDate).sort((a, b) => b.date.localeCompare(a.date));
}

export async function createSellDate(date: string, changeValue: number): Promise<SellDate> {
  const parsedDate = /^\d{4}-\d{2}-\d{2}$/.test(date) ? new Date(`${date}T00:00:00.000Z`) : new Date(date);
  if (Number.isNaN(parsedDate.getTime())) throw new Error("Sell date must be a valid date.");
  const row = await backendRequest<Record<string, unknown>>("/api/sell-dates", {
    method: "POST",
    body: JSON.stringify(toApiRecord({ date: parsedDate.toISOString(), change_value: String(changeValue) })),
  });
  return normalizeSellDate(row);
}
