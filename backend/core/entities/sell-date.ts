export type SellDate = {
  id: string;
  date: string;
  changeValue: string | null;
};

export type CreateSellDateInput = {
  date: string;
  changeValue?: string | null;
};

export type UpdateSellDateInput = {
  date?: string;
  changeValue?: string | null;
};
