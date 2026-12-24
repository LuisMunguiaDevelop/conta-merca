export type Transfer = {
  id: string;
  createdAt: string;
  date: string | null;
  description: string | null;
  amount: string;
  charge: string;
  confirmed: boolean;
  paymentId: string | null;
  bankAccountId: string | null;
};
export type CreateTransferInput = {
  date?: string | null;
  description?: string | null;
  amount?: string;
  charge?: string;
  confirmed?: boolean;
  paymentId?: string | null;
  bankAccountId?: string | null;
};
export type UpdateTransferInput = Partial<CreateTransferInput>;
