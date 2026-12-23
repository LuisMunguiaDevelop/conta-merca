import type { CreateOrderInput, Order, UpdateOrderInput } from "../entities/order.js";
export interface OrderRepository {
  findAll(): Promise<Order[]>;
  findById(id: string): Promise<Order | null>;
  syncGeneratedFavor(id: string, description: string | null, requestedAmount: number): Promise<{ creditedAmount: number; clientBalance: number }>;
  getGeneratedFavorStatus(id: string): Promise<{ overpayment: number; creditedAmount: number; pendingAmount: number; effectivePaid: number; amountDue: number }>;
  applyFavor(id: string, amount: number, description: string | null, date: string, accountId: string | null): Promise<{ paymentId: string; clientBalance: number }>;
  insert(input: CreateOrderInput): Promise<Order>;
  update(id: string, input: UpdateOrderInput): Promise<Order | null>;
  delete(id: string): Promise<boolean>;
}
