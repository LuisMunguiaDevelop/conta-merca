import { backendRequest } from "../../../lib/backend";

export type FavorSource = {
  sourceOrderId: string | null;
  manualCreditId: string | null;
  internalNumber: number | null;
  sellDate: string | null;
  description: string | null;
  generated: number;
  used: number;
  available: number;
};

type FavorAllocation = {
  paymentId: string;
  amount: number;
  date: string | null;
  isBackfill: boolean;
  internalNumber: number | null;
  sellDate: string | null;
};

export type OrderFavorTrace = {
  generated: number;
  used: number;
  available: number;
  received: (FavorAllocation & { sourceOrderId: string | null; manualDescription: string | null })[];
  usedIn: (FavorAllocation & { orderId: string })[];
};

export function getClientFavorSources(clientId: string): Promise<FavorSource[]> {
  return backendRequest<FavorSource[]>(`/api/favor-credits?clientId=${encodeURIComponent(clientId)}`);
}

export function addManualFavorCredit(
  clientId: string,
  amount: number,
  description: string,
): Promise<{ creditId: string; clientBalance: number }> {
  return backendRequest("/api/favor-credits", {
    method: "POST",
    body: JSON.stringify({ clientId, amount, description }),
  });
}

export function removeManualFavorCredit(creditId: string): Promise<{ clientBalance: number }> {
  return backendRequest(`/api/favor-credits?id=${encodeURIComponent(creditId)}`, { method: "DELETE" });
}

export function getOrderFavorTrace(orderId: string): Promise<OrderFavorTrace> {
  return backendRequest<OrderFavorTrace>(`/api/orders/${encodeURIComponent(orderId)}/favor-trace`);
}
