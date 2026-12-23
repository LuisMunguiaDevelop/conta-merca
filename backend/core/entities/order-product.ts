export type OrderProduct = {
  id: string;
  order: string;
  productName: string | null;
  quantity: number | null;
  unityPrice: string | null;
};
export type CreateOrderProductInput = {
  order: string;
  productName?: string | null;
  quantity?: number | null;
  unityPrice?: string | number | null;
};
export type UpdateOrderProductInput = Partial<Omit<CreateOrderProductInput, "order">>;
