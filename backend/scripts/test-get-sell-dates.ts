import { SellDateService } from "../core/services/sell-date.service.js";
import { NeonSellDateRepository } from "../infrastructure/database/sell-date.repository.js";
import { neonPool } from "../infrastructure/database/neon.js";
const service = new SellDateService(new NeonSellDateRepository());
try { console.log("Sell dates:", await service.getSellDates()); } finally { await neonPool.end(); }
