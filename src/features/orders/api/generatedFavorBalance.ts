import { backendRequest } from "../../../lib/backend";

/** Credits only the increase over the amount already credited for this order. */
export async function syncGeneratedFavorBalance(
  orderId: string,
  _clientId: string,
  generatedAmount: number,
  description: string | null = null,
): Promise<{ creditedAmount: number; clientBalance: number }> {
  if (!Number.isFinite(generatedAmount) || generatedAmount < 0) {
    throw new Error("The generated favor balance is invalid.");
  }
  return backendRequest<{ creditedAmount: number; clientBalance: number }>(
    `/api/orders/${encodeURIComponent(orderId)}/sync-favor`,
    { method: "POST", body: JSON.stringify({ description, amount: generatedAmount }) },
  );
}

export async function getGeneratedFavorStatus(
  orderId: string,
): Promise<{ overpayment: number; creditedAmount: number; pendingAmount: number; effectivePaid: number; amountDue: number }> {
  return backendRequest<{ overpayment: number; creditedAmount: number; pendingAmount: number; effectivePaid: number; amountDue: number }>(
    `/api/orders/${encodeURIComponent(orderId)}/favor-status`,
  );
}

export async function applyFavorBalance(
  orderId: string,
  amount: number,
  description: string | null = null,
  date: string,
  accountId: string | null = null,
): Promise<{ paymentId: string; clientBalance: number }> {
  if (!Number.isFinite(amount) || amount <= 0) {
    throw new Error("The favor balance amount must be greater than zero.");
  }
  return backendRequest<{ paymentId: string; clientBalance: number }>(
    `/api/orders/${encodeURIComponent(orderId)}/apply-favor`,
    {
      method: "POST",
      body: JSON.stringify({ amount, description, date, accountId }),
    },
  );
}
