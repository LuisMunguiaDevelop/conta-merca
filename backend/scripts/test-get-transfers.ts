import { TransferService } from "../core/services/transfer.service.js";
import { NeonTransferRepository } from "../infrastructure/database/transfer.repository.js";
import { neonPool } from "../infrastructure/database/neon.js";
const service = new TransferService(new NeonTransferRepository());
try { console.log("Transfers:", await service.getTransfers()); } finally { await neonPool.end(); }
