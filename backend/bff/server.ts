import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { env } from "../config/env.js";
import { AuthService } from "../core/services/auth.service.js";
import { BankAccountService } from "../core/services/bank-account.service.js";
import { ClientService } from "../core/services/client.service.js";
import { FavorService } from "../core/services/favor.service.js";
import { OrderProductService } from "../core/services/order-product.service.js";
import { OrderService } from "../core/services/order.service.js";
import { PaymentService } from "../core/services/payment.service.js";
import { ProductService } from "../core/services/product.service.js";
import { SellDateService } from "../core/services/sell-date.service.js";
import { TransferService } from "../core/services/transfer.service.js";
import { NeonAuthRepository } from "../infrastructure/database/auth.repository.js";
import { NeonBankAccountRepository } from "../infrastructure/database/bank-account.repository.js";
import { NeonClientRepository } from "../infrastructure/database/client.repository.js";
import { NeonFavorRepository } from "../infrastructure/database/favor.repository.js";
import { NeonOrderProductRepository } from "../infrastructure/database/order-product.repository.js";
import { NeonOrderRepository } from "../infrastructure/database/order.repository.js";
import { NeonPaymentRepository } from "../infrastructure/database/payment.repository.js";
import { NeonProductRepository } from "../infrastructure/database/product.repository.js";
import { NeonSellDateRepository } from "../infrastructure/database/sell-date.repository.js";
import { NeonTransferRepository } from "../infrastructure/database/transfer.repository.js";
import { neonPool } from "../infrastructure/database/neon.js";

const services = {
  clients: new ClientService(new NeonClientRepository()),
  products: new ProductService(new NeonProductRepository()),
  "sell-dates": new SellDateService(new NeonSellDateRepository()),
  "bank-accounts": new BankAccountService(new NeonBankAccountRepository()),
  orders: new OrderService(new NeonOrderRepository()),
  "order-products": new OrderProductService(new NeonOrderProductRepository()),
  payments: new PaymentService(new NeonPaymentRepository()),
  transfers: new TransferService(new NeonTransferRepository()),
};
const favor = new FavorService(new NeonFavorRepository());
const auth = new AuthService(new NeonAuthRepository());
type Resource = keyof typeof services;
type OperationSet = { list: () => Promise<unknown[]>; get: (id: string) => Promise<unknown>; create: (body: Record<string, unknown>) => Promise<unknown>; update: (id: string, body: Record<string, unknown>) => Promise<unknown>; delete: (id: string) => Promise<boolean> };
const operations: Record<Resource, OperationSet> = {
  clients: { list: () => services.clients.getClients(), get: (id) => services.clients.getClientById(id), create: (body) => services.clients.insertClient(body as never), update: (id, body) => services.clients.updateClient(id, body as never), delete: (id) => services.clients.deleteClient(id) },
  products: { list: () => services.products.getProducts(), get: (id) => services.products.getProductById(id), create: (body) => services.products.insertProduct(body as never), update: (id, body) => services.products.updateProduct(id, body as never), delete: (id) => services.products.deleteProduct(id) },
  "sell-dates": { list: () => services["sell-dates"].getSellDates(), get: (id) => services["sell-dates"].getSellDateById(id), create: (body) => services["sell-dates"].insertSellDate(body as never), update: (id, body) => services["sell-dates"].updateSellDate(id, body as never), delete: (id) => services["sell-dates"].deleteSellDate(id) },
  "bank-accounts": { list: () => services["bank-accounts"].getBankAccounts(), get: (id) => services["bank-accounts"].getBankAccountById(id), create: (body) => services["bank-accounts"].insertBankAccount(body as never), update: (id, body) => services["bank-accounts"].updateBankAccount(id, body as never), delete: (id) => services["bank-accounts"].deleteBankAccount(id) },
  orders: { list: () => services.orders.getOrders(), get: (id) => services.orders.getOrderById(id), create: (body) => services.orders.insertOrder(body as never), update: (id, body) => services.orders.updateOrder(id, body as never), delete: (id) => services.orders.deleteOrder(id) },
  "order-products": { list: () => services["order-products"].getOrderProducts(), get: (id) => services["order-products"].getOrderProductById(id), create: (body) => services["order-products"].insertOrderProduct(body as never), update: (id, body) => services["order-products"].updateOrderProduct(id, body as never), delete: (id) => services["order-products"].deleteOrderProduct(id) },
  payments: { list: () => services.payments.getPayments(), get: (id) => services.payments.getPaymentById(id), create: (body) => services.payments.insertPayment(body as never), update: (id, body) => services.payments.updatePayment(id, body as never), delete: (id) => services.payments.deletePayment(id) },
  transfers: { list: () => services.transfers.getTransfers(), get: (id) => services.transfers.getTransferById(id), create: (body) => services.transfers.insertTransfer(body as never), update: (id, body) => services.transfers.updateTransfer(id, body as never), delete: (id) => services.transfers.deleteTransfer(id) },
};

function send(response: ServerResponse, status: number, value: unknown): void {
  const allowedOrigin = response.getHeader("access-control-allow-origin");
  response.writeHead(status, { "content-type": "application/json; charset=utf-8", "access-control-allow-origin": typeof allowedOrigin === "string" ? allowedOrigin : env.frontendOrigins[0], "access-control-allow-methods": "GET,POST,PUT,DELETE,OPTIONS", "access-control-allow-headers": "content-type,authorization", "vary": "Origin" });
  response.end(status === 204 ? undefined : JSON.stringify(value));
}
async function readBody(request: IncomingMessage): Promise<Record<string, unknown>> {
  const chunks: Buffer[] = []; let size = 0;
  for await (const chunk of request) { const data = Buffer.from(chunk); size += data.length; if (size > 1_048_576) throw new Error("Request body exceeds 1 MB."); chunks.push(data); }
  if (!size) return {};
  const parsed: unknown = JSON.parse(Buffer.concat(chunks).toString("utf8"));
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("Request body must be a JSON object.");
  return parsed as Record<string, unknown>;
}
function bearer(request: IncomingMessage): string { const header = request.headers.authorization; return header?.startsWith("Bearer ") ? header.slice(7) : ""; }
export async function handler(request: IncomingMessage, response: ServerResponse): Promise<void> {
  const origin = request.headers.origin;
  if (origin && env.frontendOrigins.includes(origin)) response.setHeader("access-control-allow-origin", origin);
  if (request.method === "OPTIONS") { send(response, 204, null); return; }
  const url = new URL(request.url ?? "/", `http://${request.headers.host ?? "localhost"}`);
  try {
    if (url.pathname === "/api/health" && request.method === "GET") {
      await neonPool.query("SELECT 1");
      send(response, 200, { ok: true, database: "connected" });
      return;
    }
    if (url.pathname === "/api/auth/login" && request.method === "POST") { send(response, 200, await auth.login(await readBody(request) as never)); return; }
    if (url.pathname === "/api/auth/logout" && request.method === "POST") { await auth.logout(bearer(request)); send(response, 204, null); return; }
    if (url.pathname === "/api/auth/session" && request.method === "GET") { const user = await auth.validateSession(bearer(request)); send(response, user ? 200 : 401, user ?? { error: "Unauthorized" }); return; }
    const match = /^\/api\/([a-z-]+)(?:\/([^/]+))?(?:\/(confirm|sync-favor|apply-favor|favor-status|favor-trace))?$/.exec(url.pathname);
    const isFavorCredits = url.pathname === "/api/favor-credits";
    if (!match || (!isFavorCredits && !Object.hasOwn(operations, match[1]))) { send(response, 404, { error: "Not found" }); return; }
    const resource = match[1] as Resource; const id = match[2]; const api = operations[resource];
    if (env.authRequired) {
      const user = await auth.validateSession(bearer(request));
      if (!user) { send(response, 401, { error: "Unauthorized" }); return; }
    }
    if (isFavorCredits) {
      if (request.method === "GET") {
        send(response, 200, await favor.getClientSources(url.searchParams.get("clientId") ?? ""));
      } else if (request.method === "POST") {
        const body = await readBody(request);
        send(response, 201, await favor.addManualCredit(
          String(body.clientId ?? ""), Number(body.amount), typeof body.description === "string" ? body.description : "",
        ));
      } else if (request.method === "DELETE") {
        send(response, 200, await favor.removeManualCredit(url.searchParams.get("id") ?? ""));
      } else {
        send(response, 405, { error: "Method not allowed" });
      }
      return;
    }
    if (resource === "orders" && id && url.pathname.endsWith("/favor-trace") && request.method === "GET") {
      send(response, 200, await favor.getOrderTrace(decodeURIComponent(id)));
      return;
    }
    if (resource === "transfers" && id && url.pathname.endsWith("/confirm") && request.method === "POST") {
      const body = await readBody(request);
      const paymentId = typeof body.paymentId === "string" ? body.paymentId : "";
      const confirmed = await services.transfers.confirmWithPayment(id, paymentId);
      send(response, confirmed ? 204 : 409, confirmed ? null : { error: "This transfer or payment is no longer available, or their amounts do not match." });
      return;
    }
    if (resource === "orders" && id && url.pathname.endsWith("/sync-favor") && request.method === "POST") {
      const body = await readBody(request);
      const description = typeof body.description === "string" ? body.description : null;
      const amount = typeof body.amount === "number" ? body.amount : Number(body.amount);
      send(response, 200, await services.orders.syncGeneratedFavor(decodeURIComponent(id), description, amount));
      return;
    }
    if (resource === "orders" && id && url.pathname.endsWith("/favor-status") && request.method === "GET") {
      send(response, 200, await services.orders.getGeneratedFavorStatus(decodeURIComponent(id)));
      return;
    }
    if (resource === "orders" && id && url.pathname.endsWith("/apply-favor") && request.method === "POST") {
      const body = await readBody(request);
      const amount = typeof body.amount === "number" ? body.amount : Number(body.amount);
      const description = typeof body.description === "string" ? body.description : null;
      const date = typeof body.date === "string" ? body.date : "";
      const accountId = typeof body.accountId === "string" ? body.accountId : null;
      send(response, 200, await services.orders.applyFavor(decodeURIComponent(id), amount, description, date, accountId));
      return;
    }
    if (request.method === "GET" && !id) {
      if (resource === "transfers") {
        const bankAccountId = url.searchParams.get("bankAccountId");
        send(response, 200, await services.transfers.getTransfers(bankAccountId ?? undefined));
      } else {
        send(response, 200, await api.list());
      }
      return;
    }
    if (request.method === "GET" && id) { const result = await api.get(decodeURIComponent(id)); send(response, result ? 200 : 404, result ?? { error: "Not found" }); return; }
    if (request.method === "POST" && !id) { send(response, 201, await api.create(await readBody(request))); return; }
    if (request.method === "PUT" && id) { const result = await api.update(decodeURIComponent(id), await readBody(request)); send(response, result ? 200 : 404, result ?? { error: "Not found" }); return; }
    if (request.method === "DELETE" && id) { const deleted = await api.delete(decodeURIComponent(id)); send(response, deleted ? 204 : 404, deleted ? null : { error: "Not found" }); return; }
    send(response, 405, { error: "Method not allowed" });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unexpected server error.";
    const isHealth = url.pathname === "/api/health";
    send(response, isHealth ? 503 : (/invalid email or password/i.test(message) ? 401 : 400), { error: isHealth ? "Database connection failed." : message, database: isHealth ? "disconnected" : undefined });
  }
}

if (process.env.VERCEL !== "1") {
  createServer((request, response) => { void handler(request, response); }).listen(env.port, env.host, () => {
    console.log(`Conta Merca API listening on http://${env.host}:${env.port}`);
  });
}
