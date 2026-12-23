export type Payment = {
  id: string;
  createdAt: string;
  order: string | null;
  amount: string | null;
  type: string | null;
  description: string | null;
  date: string | null;
  confirmed: boolean;
  account: string | null;
  centsAdjustment: boolean;
};
export type CreatePaymentInput = {
  order?: string | null;
  amount?: string | null;
  type?: string | null;
  description?: string | null;
  date?: string | null;
  confirmed?: boolean;
  account?: string | null;
  centsAdjustment?: boolean;
};
export type UpdatePaymentInput = Partial<CreatePaymentInput>;
