import type { CreateTransferInput, Transfer, UpdateTransferInput } from "../entities/transfer.js";
import type { TransferRepository } from "../ports/transfer.repository.js";
export class TransferService {
  constructor(private readonly repository: TransferRepository) {}
  getTransfers(bankAccountId?: string): Promise<Transfer[]> {
    if (bankAccountId !== undefined) this.validatePositiveId(bankAccountId, "Bank account id");
    return this.repository.findAll(bankAccountId?.trim());
  }
  getTransferById(id: string): Promise<Transfer | null> { this.validateId(id); return this.repository.findById(id.trim()); }
  insertTransfer(input: CreateTransferInput): Promise<Transfer> {
    const validated = this.validateInput(input);
    if (!validated.bankAccountId) throw new Error("Bank account id is required.");
    return this.repository.insert(validated);
  }
  updateTransfer(id: string, input: UpdateTransferInput): Promise<Transfer | null> { this.validateId(id); return this.repository.update(id.trim(), this.validateInput(input)); }
  deleteTransfer(id: string): Promise<boolean> { this.validateId(id); return this.repository.delete(id.trim()); }
  confirmWithPayment(transferId: string, paymentId: string): Promise<boolean> {
    this.validateId(transferId);
    if (!/^[1-9]\d*$/.test(paymentId.trim())) throw new Error("Payment id must be a positive integer.");
    return this.repository.confirmWithPayment(transferId.trim(), paymentId.trim());
  }
  private validateId(id: string): void { if (!/^[1-9]\d*$/.test(id.trim())) throw new Error("Transfer id must be a positive integer."); }
  private validateInput(input: CreateTransferInput | UpdateTransferInput): CreateTransferInput {
    const output: CreateTransferInput = {};
    if (input.date !== undefined) output.date = input.date === null ? null : input.date.trim();
    if (input.description !== undefined) output.description = input.description === null ? null : input.description.trim();
    for (const field of ["amount", "charge"] as const) {
      if (input[field] !== undefined) {
        const value = input[field]!.trim();
        if (!/^[-+]?(?:0|[1-9]\d*)(?:\.\d{1,12})?$/.test(value)) throw new Error(`${field} must be numeric.`);
        output[field] = value;
      }
    }
    if (input.confirmed !== undefined) output.confirmed = input.confirmed;
    if (input.paymentId !== undefined) {
      if (input.paymentId === null) output.paymentId = null;
      else {
        if (!/^[1-9]\d*$/.test(input.paymentId.trim())) throw new Error("Payment id must be a positive integer.");
        output.paymentId = input.paymentId.trim();
      }
    }
    if (input.bankAccountId !== undefined) {
      if (input.bankAccountId === null) output.bankAccountId = null;
      else {
        this.validatePositiveId(input.bankAccountId, "Bank account id");
        output.bankAccountId = input.bankAccountId.trim();
      }
    }
    return output;
  }
  private validatePositiveId(id: string, label: string): void {
    if (!/^[1-9]\d*$/.test(id.trim())) throw new Error(`${label} must be a positive integer.`);
  }
}
