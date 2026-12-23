import type { CreateOrderProductInput, OrderProduct, UpdateOrderProductInput } from "../entities/order-product.js";
export interface OrderProductRepository {
  findAll(): Promise<OrderProduct[]>;
  findById(id: string): Promise<OrderProduct | null>;
  insert(input: CreateOrderProductInput): Promise<OrderProduct>;
  update(id: string, input: UpdateOrderProductInput): Promise<OrderProduct | null>;
  delete(id: string): Promise<boolean>;
}
