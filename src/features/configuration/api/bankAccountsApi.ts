import { backendRequest, fromApiRecord, toApiRecord } from "../../../lib/backend";
import type { BankAccount, NewBankAccount } from "../types";

function map(record: Record<string, unknown>): BankAccount {
  const account = fromApiRecord<BankAccount>(record);
  if (typeof account.name !== "string" || typeof account.bank_account !== "string") throw new Error("Backend returned an invalid bank account.");
  return { id: String(account.id), name: account.name, bank_account: account.bank_account };
}
function validate(account: NewBankAccount) {
  if (!account.name.trim()) throw new Error("Enter a bank name.");
  if (!account.bank_account.trim()) throw new Error("Enter a bank account number.");
}

export async function getBankAccounts(): Promise<BankAccount[]> {
  const rows = await backendRequest<Record<string, unknown>[]>("/api/bank-accounts");
  return rows.map(map).sort((a, b) => a.name.localeCompare(b.name));
}
export async function createBankAccount(account: NewBankAccount): Promise<BankAccount> {
  validate(account);
  return map(await backendRequest<Record<string, unknown>>("/api/bank-accounts", { method: "POST", body: JSON.stringify(toApiRecord({ name: account.name.trim(), bank_account: account.bank_account.trim() })) }));
}
export async function updateBankAccount(currentAccountNumber: string, account: NewBankAccount): Promise<BankAccount> {
  validate(account);
  const existing = (await getBankAccounts()).find((item) => item.bank_account === currentAccountNumber);
  if (!existing) throw new Error("Couldn't find the bank account.");
  return map(await backendRequest<Record<string, unknown>>(`/api/bank-accounts/${existing.id}`, { method: "PUT", body: JSON.stringify(toApiRecord({ name: account.name.trim(), bank_account: account.bank_account.trim() })) }));
}
export async function deleteBankAccount(accountNumber: string): Promise<void> {
  const existing = (await getBankAccounts()).find((item) => item.bank_account === accountNumber);
  if (!existing) throw new Error("Couldn't delete this bank account.");
  await backendRequest<void>(`/api/bank-accounts/${existing.id}`, { method: "DELETE" });
}
