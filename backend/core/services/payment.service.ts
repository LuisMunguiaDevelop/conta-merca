import type { CreatePaymentInput, Payment, UpdatePaymentInput } from "../entities/payment.js";
import type { PaymentRepository } from "../ports/payment.repository.js";
export class PaymentService {
  constructor(private readonly repository: PaymentRepository) {}
  getPayments(): Promise<Payment[]> { return this.repository.findAll(); }
  getPaymentById(id: string): Promise<Payment | null> { this.validateId(id); return this.repository.findById(id.trim()); }
  insertPayment(input: CreatePaymentInput): Promise<Payment> { return this.repository.insert(this.validateInput(input)); }
  updatePayment(id: string, input: UpdatePaymentInput): Promise<Payment | null> { this.validateId(id); return this.repository.update(id.trim(), this.validateInput(input)); }
  deletePayment(id: string): Promise<boolean> { this.validateId(id); return this.repository.delete(id.trim()); }
  private validateId(id: string): void { if (!/^[1-9]\d*$/.test(id.trim())) throw new Error("Payment id must be a positive integer."); }
  private validateInput(input: CreatePaymentInput | UpdatePaymentInput): CreatePaymentInput {
    const output: CreatePaymentInput = {};
    for (const field of ["order", "account"] as const) {
      const value = input[field];
      if (value !== undefined) {
        if (value === null) output[field] = null;
        else {
          const normalized = String(value).trim();
          if (!/^[1-9]\d*$/.test(normalized)) throw new Error(`${field} id must be a positive integer.`);
          output[field] = normalized;
        }
      }
    }
    if (input.amount !== undefined) {
      if (input.amount === null) output.amount = null;
      else {
        const amount = String(input.amount).trim();
        if (!/^[-+]?(?:0|[1-9]\d*)(?:\.\d{1,12})?$/.test(amount)) throw new Error("Amount must be numeric.");
        output.amount = amount;
      }
    }
    for (const field of ["type", "description"] as const) {
      if (input[field] !== undefined) output[field] = input[field] === null ? null : input[field]!.trim();
    }
    if (input.date !== undefined) {
      if (input.date === null) output.date = null;
      else {
        const date = input.date.trim();
        if (!date || Number.isNaN(Date.parse(date))) throw new Error("Payment date must be a valid date.");
        output.date = date;
      }
    }
    if (input.confirmed !== undefined) output.confirmed = input.confirmed;
    if (input.centsAdjustment !== undefined) output.centsAdjustment = input.centsAdjustment;
    return output;
  }
}
