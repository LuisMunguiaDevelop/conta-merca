import type { CreateSellDateInput, SellDate, UpdateSellDateInput } from "../entities/sell-date.js";
import type { SellDateRepository } from "../ports/sell-date.repository.js";

export class SellDateService {
  constructor(private readonly repository: SellDateRepository) {}

  getSellDates(): Promise<SellDate[]> { return this.repository.findAll(); }
  getSellDateById(id: string): Promise<SellDate | null> {
    this.validateId(id);
    return this.repository.findById(id.trim());
  }
  insertSellDate(input: CreateSellDateInput): Promise<SellDate> {
    return this.repository.insert(this.validateInput(input));
  }
  updateSellDate(id: string, input: UpdateSellDateInput): Promise<SellDate | null> {
    this.validateId(id);
    return this.repository.update(id.trim(), this.validateInput(input));
  }
  deleteSellDate(id: string): Promise<boolean> {
    this.validateId(id);
    return this.repository.delete(id.trim());
  }
  private validateId(id: string): void {
    if (!/^[1-9]\d*$/.test(id.trim())) throw new Error("Sell date id must be a positive integer.");
  }
  private validateInput(input: CreateSellDateInput | UpdateSellDateInput): CreateSellDateInput {
    if (input.date !== undefined) {
      const date = input.date.trim();
      if (!date) throw new Error("Sell date is required.");
      if (Number.isNaN(Date.parse(date))) throw new Error("Sell date must be a valid date.");
      input = { ...input, date };
    }
    if (input.changeValue !== undefined && input.changeValue !== null) {
      const changeValue = input.changeValue.trim();
      if (!/^[-+]?(?:0|[1-9]\d*)(?:\.\d{1,12})?$/.test(changeValue)) {
        throw new Error("Change value must be numeric.");
      }
      input = { ...input, changeValue };
    }
    if (input.date === undefined && input.changeValue === undefined) {
      throw new Error("At least one field is required.");
    }
    return input as CreateSellDateInput;
  }
}
