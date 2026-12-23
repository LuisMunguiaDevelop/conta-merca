import { OrderProductService } from "../core/services/order-product.service.js";
import { NeonOrderProductRepository } from "../infrastructure/database/order-product.repository.js";
import { neonPool } from "../infrastructure/database/neon.js";
const service = new OrderProductService(new NeonOrderProductRepository());
try { console.log("Order products:", await service.getOrderProducts()); } finally { await neonPool.end(); }
