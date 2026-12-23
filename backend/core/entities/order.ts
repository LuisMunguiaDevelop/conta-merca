export type Order = {
  id: string;
  clientId: string;
  sellDateId: string | null;
  internalNumber: number | null;
  subtotal: string;
  total: string | null;
  payed: string;
  comments: string;
  payedCheck: boolean;
};

export type CreateOrderInput = {
  clientId: string;
  sellDateId?: string | null;
  internalNumber?: number | null;
  subtotal?: string;
  total?: string | null;
  payed?: string;
  comments?: string;
  payedCheck?: boolean;
};

export type UpdateOrderInput = Partial<CreateOrderInput>;
