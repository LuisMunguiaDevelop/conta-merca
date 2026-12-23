import type { CreateOrderInput, Order, UpdateOrderInput } from "../entities/order.js";
import type { OrderRepository } from "../ports/order.repository.js";

export class OrderService {
  constructor(private readonly repository: OrderRepository) {}
  getOrders(): Promise<Order[]> { return this.repository.findAll(); }
  getOrderById(id: string): Promise<Order | null> { this.validateId(id); return this.repository.findById(id.trim()); }
  syncGeneratedFavor(id: string, description: string | null, requestedAmount: number): Promise<{ creditedAmount: number; clientBalance: number }> {
    this.validateId(id);
    if (!Number.isFinite(requestedAmount) || requestedAmount <= 0) throw new Error("Favor amount must be greater than zero.");
    if (!description?.trim()) throw new Error("Favor description is required.");
    return this.repository.syncGeneratedFavor(id.trim(), description.trim(), requestedAmount);
  }
  getGeneratedFavorStatus(id: string): Promise<{ overpayment: number; creditedAmount: number; pendingAmount: number; effectivePaid: number; amountDue: number }> {
    this.validateId(id);
    return this.repository.getGeneratedFavorStatus(id.trim());
  }
  applyFavor(id: string, amount: number, description: string | null, date: string, accountId: string | null): Promise<{ paymentId: string; clientBalance: number }> {
    this.validateId(id);
    if (!Number.isFinite(amount) || amount <= 0) throw new Error("Favor amount must be greater than zero.");
    if (!date || Number.isNaN(Date.parse(date))) throw new Error("Payment date must be valid.");
    if (accountId !== null) {
      if (!/^[1-9]\d*$/.test(accountId.trim())) throw new Error("Bank account id must be a positive integer.");
      accountId = accountId.trim();
    }
    return this.repository.applyFavor(id.trim(), amount, description, date, accountId);
  }
  insertOrder(input: CreateOrderInput): Promise<Order> {
    return this.repository.insert(this.validateInput(input, true) as CreateOrderInput);
  }
  updateOrder(id: string, input: UpdateOrderInput): Promise<Order | null> {
    this.validateId(id);
    return this.repository.update(id.trim(), this.validateInput(input, false));
  }
  deleteOrder(id: string): Promise<boolean> { this.validateId(id); return this.repository.delete(id.trim()); }
  private validateId(id: string): void { if (!/^[1-9]\d*$/.test(id.trim())) throw new Error("Order id must be a positive integer."); }
  private validateInput(
    input: CreateOrderInput | UpdateOrderInput,
    creating: boolean,
  ): CreateOrderInput | UpdateOrderInput {
    if (creating && (!input.clientId || !String(input.clientId).trim())) throw new Error("Client id is required.");
    const output = { ...input } as CreateOrderInput;
    if (input.clientId !== undefined) {
      const clientId = String(input.clientId).trim();
      if (!/^[1-9]\d*$/.test(clientId)) throw new Error("Client id must be a positive integer.");
      output.clientId = clientId;
    }
    if (input.sellDateId !== undefined && input.sellDateId !== null) {
      if (!/^[1-9]\d*$/.test(input.sellDateId.trim())) throw new Error("Sell date id must be a positive integer.");
      output.sellDateId = input.sellDateId.trim();
    }
    for (const field of ["subtotal", "total", "payed"] as const) {
      const value = input[field];
      if (value !== undefined && value !== null) {
        const trimmed = typeof value === "number" ? String(value) : String(value).trim();
        if (!/^[-+]?(?:0|[1-9]\d*)(?:\.\d{1,12})?$/.test(trimmed)) throw new Error(`${field} must be numeric.`);
        output[field] = trimmed;
      }
    }
    if (input.internalNumber !== undefined && input.internalNumber !== null && (!Number.isInteger(input.internalNumber) || input.internalNumber < 0)) {
      throw new Error("Internal number must be a non-negative integer.");
    }
    if (input.comments !== undefined) output.comments = input.comments.trim();
    return output as CreateOrderInput;
  }
}
