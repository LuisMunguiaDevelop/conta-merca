export type BankAccount = {
  id: string;
  name: string;
  bank_account: string;
};

export type NewBankAccount = {
  name: string;
  bank_account: string;
};

export const DEFAULT_BANK_ACCOUNT_KEY = "conta-merca.default-bank-account";
