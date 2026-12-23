export type BankAccount = {
  id: string;
  name: string | null;
  bankAccount: string | null;
};
export type CreateBankAccountInput = {
  name?: string | null;
  bankAccount?: string | null;
};
export type UpdateBankAccountInput = Partial<CreateBankAccountInput>;
