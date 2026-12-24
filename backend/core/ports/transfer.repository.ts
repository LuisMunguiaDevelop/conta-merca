import type { CreateTransferInput, Transfer, UpdateTransferInput } from "../entities/transfer.js";
export interface TransferRepository {
  findAll(bankAccountId?: string): Promise<Transfer[]>;
  findById(id: string): Promise<Transfer | null>;
  insert(input: CreateTransferInput): Promise<Transfer>;
  update(id: string, input: UpdateTransferInput): Promise<Transfer | null>;
  delete(id: string): Promise<boolean>;
  confirmWithPayment(transferId: string, paymentId: string): Promise<boolean>;
}
