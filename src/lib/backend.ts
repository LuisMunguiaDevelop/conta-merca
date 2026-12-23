const configuredBaseUrl = import.meta.env.VITE_BACKEND_URL?.trim();
const isLocalHost = ["localhost", "127.0.0.1"].includes(window.location.hostname);
const baseUrl = (
  isLocalHost
    ? (configuredBaseUrl || "http://127.0.0.1:8787")
    : ""
).replace(/\/$/, "");

export class BackendError extends Error {
  constructor(message: string, readonly status: number) { super(message); this.name = "BackendError"; }
}

export async function backendRequest<T>(path: string, init: RequestInit = {}): Promise<T> {
  const token = localStorage.getItem("conta-merca-auth");
  let authorization: string | undefined;
  try { authorization = token ? (JSON.parse(token) as { access_token?: string }).access_token : undefined; } catch { localStorage.removeItem("conta-merca-auth"); }
  const response = await fetch(`${baseUrl}${path}`, {
    ...init,
    headers: { "content-type": "application/json", ...(authorization ? { authorization: `Bearer ${authorization}` } : {}), ...(init.headers ?? {}) },
  });
  if (response.status === 204) return undefined as T;
  const body: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const message = body && typeof body === "object" && "error" in body ? String(body.error) : `Backend request failed (${response.status}).`;
    throw new BackendError(message, response.status);
  }
  return body as T;
}

export function toApiRecord<T extends Record<string, unknown>>(record: T): Record<string, unknown> {
  return Object.fromEntries(Object.entries(record).map(([key, value]) => [key.replace(/_([a-z])/g, (_, letter: string) => letter.toUpperCase()), value]));
}

export function fromApiRecord<T>(record: Record<string, unknown>): T {
  return Object.fromEntries(Object.entries(record).map(([key, value]) => [key.replace(/[A-Z]/g, (letter) => `_${letter.toLowerCase()}`), value])) as T;
}
