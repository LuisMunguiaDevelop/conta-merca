export type Transfer = {
  id: string;
  date: string;
  description: string;
  amount: number;
  charge: number;
  confirmed: boolean;
  payment_id: string | null;
  bankAccountId: string | null;
};

export type NewTransfer = {
  date: string;
  description: string;
  amount: number;
  charge: number;
  bankAccountId?: string;
};
