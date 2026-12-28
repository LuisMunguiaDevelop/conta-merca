import type { FavorSource, OrderFavorTrace } from "../entities/favor.js";

export interface FavorRepository {
  findClientSources(clientId: string): Promise<FavorSource[]>;
  addManualCredit(clientId: string, amount: number, description: string): Promise<{ creditId: string; clientBalance: number }>;
  removeManualCredit(creditId: string): Promise<{ clientBalance: number }>;
  getOrderTrace(orderId: string): Promise<OrderFavorTrace>;
}
