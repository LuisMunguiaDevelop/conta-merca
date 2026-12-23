import type { CreatePaymentInput, Payment, UpdatePaymentInput } from "../entities/payment.js";
export interface PaymentRepository {
  findAll(): Promise<Payment[]>;
  findById(id: string): Promise<Payment | null>;
  insert(input: CreatePaymentInput): Promise<Payment>;
  update(id: string, input: UpdatePaymentInput): Promise<Payment | null>;
  delete(id: string): Promise<boolean>;
}
