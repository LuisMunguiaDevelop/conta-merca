import { OrderService } from "../core/services/order.service.js";
import { NeonOrderRepository } from "../infrastructure/database/order.repository.js";
import { neonPool } from "../infrastructure/database/neon.js";
const service = new OrderService(new NeonOrderRepository());
try { console.log("Orders:", await service.getOrders()); } finally { await neonPool.end(); }
