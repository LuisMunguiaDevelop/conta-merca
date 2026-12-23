import { PaymentService } from "../core/services/payment.service.js";
import { NeonPaymentRepository } from "../infrastructure/database/payment.repository.js";
import { neonPool } from "../infrastructure/database/neon.js";
const service = new PaymentService(new NeonPaymentRepository());
try { console.log("Payments:", await service.getPayments()); } finally { await neonPool.end(); }
