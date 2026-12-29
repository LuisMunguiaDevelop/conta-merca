import { backendRequest } from "../../../lib/backend";
import { getBankAccounts } from "../../configuration/api/bankAccountsApi";
import type { NewTransfer, Transfer } from "../types";

type TransferRow = {
  id: string;
  date: string | null;
  description: string | null;
  amount: string | number | null;
  charge: string | number | null;
  confirmed: boolean;
  paymentId: string | null;
  bankAccountId: string | null;
};
type PaymentRow = {
  id: string;
  order: string | null;
  amount: string | null;
  date: string | null;
  type: string | null;
  confirmed: boolean;
  account: string | null;
};
type OrderRow = { id: string; internalNumber: number | null; clientId: string };
type ClientRow = { id: string; name: string | null };

export type MatchingPayment = {
  id: string;
  orderId: string | null;
  clientName: string;
  orderNumber: number | null;
  amount: number;
  date: string | null;
  type: string;
  confirmed: boolean;
  accountId: string | null;
  accountName: string;
};

export async function getMatchingPayments(amount: number): Promise<MatchingPayment[]> {
  const [payments, orders, clients, bankAccounts] = await Promise.all([
    backendRequest<PaymentRow[]>("/api/payments"),
    backendRequest<OrderRow[]>("/api/orders"),
    backendRequest<ClientRow[]>("/api/clients"),
    getBankAccounts(),
  ]);
  const ordersById = new Map(orders.map((order) => [order.id, order]));
  const clientsById = new Map(clients.map((client) => [client.id, client.name]));
  const bankAccountsById = new Map(
    bankAccounts.map((account) => [account.id, `${account.name} - ${account.bank_account}`]),
  );
  return payments
    .filter((payment) => !payment.confirmed && Number(payment.amount ?? 0) === amount)
    .sort((a, b) => b.id.localeCompare(a.id, undefined, { numeric: true }))
    .map((payment) => {
      const order = payment.order ? ordersById.get(payment.order) : undefined;
      return {
        id: payment.id,
        orderId: payment.order,
        clientName: order ? clientsById.get(order.clientId) ?? "—" : "—",
        orderNumber: order?.internalNumber ?? null,
        amount: Number(payment.amount ?? 0),
        date: payment.date,
        type: payment.type ?? "—",
        confirmed: payment.confirmed,
        accountId: payment.account,
        accountName: payment.account
          ? bankAccountsById.get(payment.account) ?? "Cuenta bancaria desconocida"
          : "Sin cuenta bancaria",
      };
    });
}

export async function confirmTransferWithPayment(transferId: string, paymentId: string): Promise<void> {
  await backendRequest<void>(`/api/transfers/${encodeURIComponent(transferId)}/confirm`, {
    method: "POST",
    body: JSON.stringify({ paymentId }),
  });
}

export async function deleteTransfer(transferId: string): Promise<void> {
  await backendRequest<void>(`/api/transfers/${encodeURIComponent(transferId)}`, { method: "DELETE" });
}

function mapTransfer(row: TransferRow): Transfer {
  const amount = Number(row.amount ?? 0);
  const charge = Number(row.charge ?? 0);
  if (!Number.isFinite(amount) || amount < 0 || !Number.isFinite(charge) || charge < 0) {
    throw new Error(`La transferencia ${row.id} tiene un monto inválido.`);
  }
  if (!row.date || Number.isNaN(new Date(row.date).getTime())) {
    throw new Error(`La transferencia ${row.id} tiene una fecha inválida.`);
  }
  return {
    id: String(row.id),
    date: row.date,
    description: row.description ?? "",
    amount,
    charge,
    confirmed: row.confirmed,
    payment_id: row.paymentId,
    bankAccountId: row.bankAccountId,
  };
}

export async function getTransfers(bankAccountId: string): Promise<Transfer[]> {
  if (!bankAccountId) throw new Error("Selecciona una cuenta bancaria.");
  const rows = await backendRequest<TransferRow[]>(`/api/transfers?bankAccountId=${encodeURIComponent(bankAccountId)}`);
  return rows.filter((row) => !row.confirmed).map(mapTransfer).sort((a, b) => b.date.localeCompare(a.date));
}

export async function createTransfers(rows: NewTransfer[], bankAccountId: string): Promise<Transfer[]> {
  if (rows.length === 0) throw new Error("Agrega al menos una transferencia.");
  if (!bankAccountId) throw new Error("Selecciona una cuenta bancaria.");
  const created: Transfer[] = [];
  for (const row of rows) {
    const date = new Date(row.date);
    if (Number.isNaN(date.getTime())) throw new Error("Una transferencia tiene una fecha inválida.");
    if (!Number.isFinite(row.amount) || row.amount < 0 || !Number.isFinite(row.charge) || row.charge < 0) {
      throw new Error("Cada transferencia necesita montos válidos de abono y cargo.");
    }
    const result = await backendRequest<TransferRow>("/api/transfers", {
      method: "POST",
      body: JSON.stringify({
        date: date.toISOString(),
        description: row.description.trim(),
        amount: String(row.amount),
        charge: String(row.charge),
        confirmed: false,
        paymentId: null,
        bankAccountId,
      }),
    });
    created.push(mapTransfer(result));
  }
  return created.sort((a, b) => b.date.localeCompare(a.date));
}
