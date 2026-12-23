import { SellDateService } from "../core/services/sell-date.service.js";
import { NeonSellDateRepository } from "../infrastructure/database/sell-date.repository.js";
import { neonPool } from "../infrastructure/database/neon.js";
const service = new SellDateService(new NeonSellDateRepository());
let id: string | null = null;
try {
  const inserted = await service.insertSellDate({ date: "2026-12-19 12:00:00", changeValue: "1.25" }); id = inserted.id;
  const updated = await service.updateSellDate(id, { changeValue: "2.50" });
  if (!updated || updated.changeValue !== "2.50") throw new Error("Sell date update verification failed.");
  if (!await service.deleteSellDate(id)) throw new Error("Sell date delete failed."); id = null;
  if (await service.getSellDateById(inserted.id) !== null) throw new Error("Sell date still exists.");
  console.log("Sell date CRUD temporary record removed.");
} catch (error) { console.error(error); process.exitCode = 1; } finally { if (id) await neonPool.query("DELETE FROM public.sell_dates WHERE id=$1",[id]); await neonPool.end(); }
