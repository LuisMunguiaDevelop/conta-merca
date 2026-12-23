import type { BankAccount, CreateBankAccountInput, UpdateBankAccountInput } from "../entities/bank-account.js";
export interface BankAccountRepository {
  findAll(): Promise<BankAccount[]>;
  findById(id: string): Promise<BankAccount | null>;
  insert(input: CreateBankAccountInput): Promise<BankAccount>;
  update(id: string, input: UpdateBankAccountInput): Promise<BankAccount | null>;
  delete(id: string): Promise<boolean>;
}
