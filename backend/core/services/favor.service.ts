import type { FavorSource, OrderFavorTrace } from "../entities/favor.js";
import type { FavorRepository } from "../ports/favor.repository.js";

export class FavorService {
  constructor(private readonly repository: FavorRepository) {}

  getClientSources(clientId: string): Promise<FavorSource[]> {
    return this.repository.findClientSources(this.validateId(clientId, "Client"));
  }

  addManualCredit(clientId: string, amount: number, description: string): Promise<{ creditId: string; clientBalance: number }> {
    const id = this.validateId(clientId, "Client");
    if (!Number.isFinite(amount) || amount <= 0) throw new Error("Favor amount must be greater than zero.");
    if (!description.trim()) throw new Error("Favor description is required.");
    return this.repository.addManualCredit(id, amount, description.trim());
  }

  removeManualCredit(creditId: string): Promise<{ clientBalance: number }> {
    return this.repository.removeManualCredit(this.validateId(creditId, "Favor credit"));
  }

  getOrderTrace(orderId: string): Promise<OrderFavorTrace> {
    return this.repository.getOrderTrace(this.validateId(orderId, "Order"));
  }

  private validateId(id: string, label: string): string {
    const trimmed = id.trim();
    if (!/^[1-9]\d*$/.test(trimmed)) throw new Error(`${label} id must be a positive integer.`);
    return trimmed;
  }
}
