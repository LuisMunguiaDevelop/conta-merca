import type { BankAccount, CreateBankAccountInput, UpdateBankAccountInput } from "../entities/bank-account.js";
import type { BankAccountRepository } from "../ports/bank-account.repository.js";
export class BankAccountService {
  constructor(private readonly repository: BankAccountRepository) {}
  getBankAccounts(): Promise<BankAccount[]> { return this.repository.findAll(); }
  getBankAccountById(id: string): Promise<BankAccount | null> { this.validateId(id); return this.repository.findById(id.trim()); }
  insertBankAccount(input: CreateBankAccountInput): Promise<BankAccount> { return this.repository.insert(this.validateInput(input)); }
  updateBankAccount(id: string, input: UpdateBankAccountInput): Promise<BankAccount | null> { this.validateId(id); return this.repository.update(id.trim(), this.validateInput(input)); }
  deleteBankAccount(id: string): Promise<boolean> { this.validateId(id); return this.repository.delete(id.trim()); }
  private validateId(id: string): void { if (!/^[1-9]\d*$/.test(id.trim())) throw new Error("Bank account id must be a positive integer."); }
  private validateInput(input: CreateBankAccountInput | UpdateBankAccountInput): CreateBankAccountInput {
    const output: CreateBankAccountInput = {};
    if (input.name !== undefined) output.name = input.name === null ? null : input.name.trim();
    if (input.bankAccount !== undefined) output.bankAccount = input.bankAccount === null ? null : input.bankAccount.trim();
    return output;
  }
}
