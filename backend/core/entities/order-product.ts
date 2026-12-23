export type OrderProduct = {
  id: string;
  order: string;
  productName: string | null;
  quantity: number | null;
  unityPrice: string | null;
  status: "NORMAL" | "CANCELADO" | "ACTUALIZADO";
};
export type CreateOrderProductInput = {
  order: string;
  productName?: string | null;
  quantity?: number | null;
  unityPrice?: string | number | null;
  status?: "NORMAL" | "CANCELADO" | "ACTUALIZADO";
};
export type UpdateOrderProductInput = Partial<Omit<CreateOrderProductInput, "order">>;
