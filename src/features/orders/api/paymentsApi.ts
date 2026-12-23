import { backendRequest } from "../../../lib/backend";

type PaymentRecord = {
  id: number | string;
  amount: number | string;
  type: string | null;
  description: string | null;
  date: string;
  confirmed: boolean | null;
  account: number | string | null;
  centsAdjustment: boolean;
};

export type OrderPayment = {
  id: string;
  amount: number;
  type: string;
  description: string | null;
  date: string;
  confirmed: boolean;
  account: string | null;
  centsAdjustment: boolean;
};

export type NewOrderPayment = {
  amount: number;
  type: string;
  description: string | null;
  date: string;
  confirmed?: boolean;
  account?: string | null;
};

type PaymentApiRecord = {
  id: string | number;
  amount: string | number | null;
  type: string | null;
  description: string | null;
  date: string | null;
  confirmed: boolean | null;
  account: string | number | null;
  order: string | number | null;
  centsAdjustment?: boolean;
};

function mapPayment(record: PaymentRecord): OrderPayment {
  const amount = Number(record.amount);
  if (!Number.isFinite(amount) || amount <= 0) {
    throw new Error(`Payment ${record.id} has an invalid amount.`);
  }
  if (
    typeof record.type !== "string" ||
    (record.description !== null && typeof record.description !== "string")
  ) {
    throw new Error(`Payment ${record.id} has invalid text fields.`);
  }
  if (Number.isNaN(new Date(record.date).getTime())) {
    throw new Error(`Payment ${record.id} has an invalid date.`);
  }
  if (typeof record.confirmed !== "boolean") {
    throw new Error(`Payment ${record.id} has an invalid confirmation status.`);
  }
  if (
    record.account !== null &&
    typeof record.account !== "string" &&
    typeof record.account !== "number"
  ) {
    throw new Error(`Payment ${record.id} has an invalid account.`);
  }

  return {
    id: String(record.id),
    amount,
    type: record.type,
    description: record.description,
    date: record.date,
    confirmed: record.confirmed,
    account: record.account === null ? null : String(record.account),
    centsAdjustment: record.centsAdjustment ?? false,
  };
}

export async function getOrderPayments(orderId: string): Promise<OrderPayment[]> {
  const records = await backendRequest<PaymentApiRecord[]>("/api/payments");
  return records
    .filter((record) => record.order !== null && String(record.order) === orderId)
    .map((record) => mapPayment(record as unknown as PaymentRecord))
    .sort((first, second) => second.date.localeCompare(first.date));
}

export async function createOrderPayment(
  orderId: string,
  payment: NewOrderPayment,
): Promise<OrderPayment> {
  if (!Number.isFinite(payment.amount) || payment.amount <= 0) {
    throw new Error("Payment amount must be greater than zero.");
  }
  if (!payment.type.trim()) {
    throw new Error("Payment type is required.");
  }
  const paymentDate = new Date(payment.date);
  if (Number.isNaN(paymentDate.getTime())) {
    throw new Error("Payment date must be valid.");
  }
  const data = await backendRequest<PaymentApiRecord>("/api/payments", {
    method: "POST",
    body: JSON.stringify({
      order: orderId,
      amount: payment.amount,
      type: payment.type.trim(),
      description: payment.description?.trim() || null,
      date: paymentDate.toISOString(),
      confirmed: payment.confirmed ?? false,
      account: payment.account ?? null,
    }),
  });
  return mapPayment(data as unknown as PaymentRecord);
}

export async function confirmOrderPayment(
  paymentId: string,
): Promise<void> {
  await backendRequest(`/api/payments/${encodeURIComponent(paymentId)}`, {
    method: "PUT",
    body: JSON.stringify({ confirmed: true }),
  });
}

export async function updateOrderPayment(
  paymentId: string,
  payment: {
    amount: number;
    type?: string;
    description?: string | null;
    date?: string;
    account?: string | null;
  },
): Promise<OrderPayment> {
  if (!Number.isFinite(payment.amount) || payment.amount <= 0) {
    throw new Error("Payment amount must be greater than zero.");
  }
  if (payment.type !== undefined && !payment.type.trim()) {
    throw new Error("Payment type is required.");
  }
  if (payment.date !== undefined) {
    const paymentDate = new Date(payment.date);
    if (Number.isNaN(paymentDate.getTime())) {
      throw new Error("Payment date must be valid.");
    }
  }
  const body: Record<string, unknown> = { amount: payment.amount };
  if (payment.type !== undefined) body.type = payment.type.trim();
  if (payment.description !== undefined) body.description = payment.description?.trim() || null;
  if (payment.date !== undefined) body.date = new Date(payment.date!).toISOString();
  if (payment.account !== undefined) body.account = payment.account;

  const data = await backendRequest<PaymentApiRecord>(
    `/api/payments/${encodeURIComponent(paymentId)}`,
    {
      method: "PUT",
      body: JSON.stringify(body),
    },
  );
  return mapPayment(data as unknown as PaymentRecord);
}
