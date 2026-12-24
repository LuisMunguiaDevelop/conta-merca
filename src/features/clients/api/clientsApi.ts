import { backendRequest, fromApiRecord, toApiRecord } from "../../../lib/backend";
import type { Client, NewClient } from "../types";

function mapClient(row: Record<string, unknown>): Client {
  const client = fromApiRecord<Client>(row);
  return {
    id: String(client.id),
    name: String(client.name ?? ""),
    phone: String(client.phone ?? ""),
    favor_balance: Number(client.favor_balance),
  };
}

export async function getClients(): Promise<Client[]> {
  const rows = await backendRequest<Record<string, unknown>[]>("/api/clients");
  return rows.map(mapClient).sort((a, b) => a.name.localeCompare(b.name));
}

export async function createClient(client: NewClient): Promise<Client> {
  const data = await backendRequest<Record<string, unknown>>("/api/clients", {
    method: "POST",
    body: JSON.stringify(toApiRecord({ name: client.name, phone: client.phone, favor_balance: "0" })),
  });
  return mapClient(data);
}

export async function updateClient(clientId: string, client: NewClient): Promise<Client> {
  const existing = (await getClients()).find((item) => item.id === clientId);
  if (!existing) throw new Error(`Couldn't find client ${clientId}.`);
  const data = await backendRequest<Record<string, unknown>>(`/api/clients/${encodeURIComponent(clientId)}`, {
    method: "PUT",
    body: JSON.stringify(toApiRecord({ name: client.name, phone: client.phone, favor_balance: existing.favor_balance })),
  });
  return mapClient(data);
}

export async function updateFavorBalance(clientId: string, favorBalance: number): Promise<Client> {
  const existing = (await getClients()).find((item) => item.id === clientId);
  if (!existing) throw new Error(`Couldn't find client ${clientId}.`);
  const data = await backendRequest<Record<string, unknown>>(`/api/clients/${encodeURIComponent(clientId)}`, {
    method: "PUT",
    body: JSON.stringify(toApiRecord({ name: existing.name, phone: existing.phone, favor_balance: String(favorBalance) })),
  });
  return mapClient(data);
}

export async function getFavorBalance(clientId: string): Promise<number> {
  const row = await backendRequest<Record<string, unknown>>(`/api/clients/${encodeURIComponent(clientId)}`);
  const favorBalance = Number(fromApiRecord<Client>(row).favor_balance);
  if (!Number.isFinite(favorBalance) || favorBalance < 0) throw new Error("Este cliente tiene un saldo a favor no válido.");
  return favorBalance;
}

export async function createMissingClients(names: string[]): Promise<Map<string, string>> {
  const existingClients = await getClients();
  const clientIdsByName = new Map(existingClients.map((client) => [client.name.trim().toLocaleLowerCase(), client.id]));
  const newNames = new Map<string, string>();
  for (const name of names) {
    const trimmedName = name.trim();
    const normalizedName = trimmedName.toLocaleLowerCase();
    if (trimmedName && !clientIdsByName.has(normalizedName)) newNames.set(normalizedName, trimmedName);
  }
  for (const [normalizedName, name] of newNames) {
    const client = await createClient({ name, phone: "" });
    clientIdsByName.set(normalizedName, client.id);
  }
  return clientIdsByName;
}
