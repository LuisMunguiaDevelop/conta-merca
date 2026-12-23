import { BankAccountService } from "../core/services/bank-account.service.js";
import { NeonBankAccountRepository } from "../infrastructure/database/bank-account.repository.js";
import { neonPool } from "../infrastructure/database/neon.js";
const service = new BankAccountService(new NeonBankAccountRepository());
try { console.log("Bank accounts:", await service.getBankAccounts()); } finally { await neonPool.end(); }
