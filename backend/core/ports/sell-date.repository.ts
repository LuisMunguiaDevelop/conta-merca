import type { CreateSellDateInput, SellDate, UpdateSellDateInput } from "../entities/sell-date.js";

export interface SellDateRepository {
  findAll(): Promise<SellDate[]>;
  findById(id: string): Promise<SellDate | null>;
  insert(input: CreateSellDateInput): Promise<SellDate>;
  update(id: string, input: UpdateSellDateInput): Promise<SellDate | null>;
  delete(id: string): Promise<boolean>;
}
