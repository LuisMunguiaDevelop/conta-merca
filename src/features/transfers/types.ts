export type Transfer = {
  id: string;
  date: string;
  description: string;
  amount: number;
  charge: number;
  confirmed: boolean;
  payment_id: string | null;
};

export type NewTransfer = {
  date: string;
  description: string;
  amount: number;
  charge: number;
};
