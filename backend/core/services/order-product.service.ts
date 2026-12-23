import type { CreateOrderProductInput, OrderProduct, UpdateOrderProductInput } from "../entities/order-product.js";
import type { OrderProductRepository } from "../ports/order-product.repository.js";
export class OrderProductService {
  constructor(private readonly repository: OrderProductRepository) {}
  getOrderProducts(): Promise<OrderProduct[]> { return this.repository.findAll(); }
  getOrderProductById(id: string): Promise<OrderProduct | null> { this.validateId(id); return this.repository.findById(id.trim()); }
  insertOrderProduct(input: CreateOrderProductInput): Promise<OrderProduct> { return this.repository.insert(this.validateInput(input, true)); }
  updateOrderProduct(id: string, input: UpdateOrderProductInput): Promise<OrderProduct | null> { this.validateId(id); return this.repository.update(id.trim(), this.validateInput(input, false)); }
  deleteOrderProduct(id: string): Promise<boolean> { this.validateId(id); return this.repository.delete(id.trim()); }
  private validateId(id: string): void { if (!/^[1-9]\d*$/.test(id.trim())) throw new Error("Order product id must be a positive integer."); }
  private validateInput(input: CreateOrderProductInput | UpdateOrderProductInput, creating: boolean): CreateOrderProductInput {
    const output: CreateOrderProductInput = { ...input } as CreateOrderProductInput;
    if (creating) {
      const order = (input as CreateOrderProductInput).order?.trim();
      if (!order || !/^[1-9]\d*$/.test(order)) throw new Error("Order id must be a positive integer.");
      output.order = order;
    }
    if (input.productName !== undefined && input.productName !== null) output.productName = input.productName.trim();
    if (input.quantity !== undefined && input.quantity !== null && (!Number.isInteger(input.quantity) || input.quantity < 0)) throw new Error("Quantity must be a non-negative integer.");
    if (input.unityPrice !== undefined && input.unityPrice !== null) {
      const unityPrice = String(input.unityPrice).trim();
      if (!/^[-+]?(?:0|[1-9]\d*)(?:\.\d{1,12})?$/.test(unityPrice)) throw new Error("Unity price must be numeric.");
      output.unityPrice = unityPrice;
    }
    if (input.status !== undefined) {
      if (!["NORMAL", "CANCELADO", "ACTUALIZADO"].includes(input.status)) {
        throw new Error("Order product status must be NORMAL, CANCELADO or ACTUALIZADO.");
      }
      output.status = input.status;
    }
    return output;
  }
}
