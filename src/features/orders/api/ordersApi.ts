import { BackendError, backendRequest } from "../../../lib/backend";
import type { OrderClient } from "../types";

export type NewOrder = {
  client_id: string;
  sell_date_id: string;
  internal_number: number;
  products: NewOrderProduct[];
};

export type NewOrderProduct = {
  product_name: string;
  quantity: number;
  unity_price: number;
};

type SalesOrderProductRecord = {
  id: number | string;
  product_name: string | null;
  quantity: number | null;
  unity_price: number | string | null;
  status?: "NORMAL" | "CANCELADO" | "ACTUALIZADO" | null;
};

export type SalesOrder = {
  id: string;
  clientId: string;
  internalNumber: number | null;
  clientName: string | null;
  total: number | null;
  payed: number;
  comments: string | null;
  payedCheck: boolean;
  /** Favor balance this order generated, and the part not used yet in other orders. */
  favorCredited: number;
  favorAvailable: number;
};

export type SalesOrderProduct = {
  id: string;
  productName: string | null;
  quantity: number | null;
  unitPrice: number | null;
  status: "NORMAL" | "CANCELADO" | "ACTUALIZADO";
};

export type OrderResumeData = {
  clientId: string;
  clientName: string | null;
  internalNumber: number | null;
  sellDate: string;
  changeValue: number | null;
  total: number | null;
  payedCheck: boolean;
  products: SalesOrderProduct[];
};

export type NewSalesOrderProduct = {
  productName: string;
  quantity: number;
  unitPrice: number;
};

export type BulkOrderClient = { clientId: string; quantity: number };

type OrderProductRow = {
  id: string | number;
  order: string;
  productName: string | null;
  quantity: number | null;
  unityPrice: string | number | null;
  status?: "NORMAL" | "CANCELADO" | "ACTUALIZADO" | null;
};

type UnconfirmedProduct =
  | { orderId: string; previousProductIds: Set<string> }
  | { orderId: string; productId: string; expectedQuantity: number };

/** What a bulk save already did. Pass the same object when retrying so nothing is added twice. */
export type BulkSaveProgress = {
  savedClientIds: Set<string>;
  createdClientIds: Set<string>;
  /** Orders whose product was added but whose totals still need updating. */
  staleTotalOrderIds: Set<string>;
  /** Requests that failed without telling us whether the product was added. */
  unconfirmed: Map<string, UnconfirmedProduct>;
};

export function createBulkSaveProgress(): BulkSaveProgress {
  return { savedClientIds: new Set(), createdClientIds: new Set(), staleTotalOrderIds: new Set(), unconfirmed: new Map() };
}

/**
 * The line a repeated product should be added to. A line with another price is kept apart so its
 * amount doesn't change, and a line marked as removed is never brought back.
 */
function findMatchingLine(rows: OrderProductRow[], orderId: string, product: NewSalesOrderProduct) {
  const name = product.productName.trim().toLocaleLowerCase();
  return rows.find((row) =>
    String(row.order) === orderId &&
    row.status !== "CANCELADO" &&
    row.productName?.trim().toLocaleLowerCase() === name &&
    row.unityPrice !== null &&
    Number(row.unityPrice) === product.unitPrice
  );
}

async function resolveUnconfirmedProducts(product: NewSalesOrderProduct, progress: BulkSaveProgress): Promise<void> {
  if (!progress.unconfirmed.size) return;
  const rows = await backendRequest<OrderProductRow[]>("/api/order-products");
  for (const [clientId, change] of progress.unconfirmed) {
    const wasSaved = "productId" in change
      ? rows.some((row) => String(row.id) === change.productId && row.quantity === change.expectedQuantity)
      : rows.some((row) =>
        String(row.order) === change.orderId &&
        !change.previousProductIds.has(String(row.id)) &&
        row.productName === product.productName.trim()
      );
    if (wasSaved) {
      progress.savedClientIds.add(clientId);
      progress.staleTotalOrderIds.add(change.orderId);
    }
  }
  progress.unconfirmed.clear();
}

async function updateStaleTotals(progress: BulkSaveProgress): Promise<void> {
  for (const orderId of [...progress.staleTotalOrderIds]) {
    await updateOrderTotals(orderId);
    progress.staleTotalOrderIds.delete(orderId);
  }
}

async function updateOrderTotals(orderId: string): Promise<void> {
  const [order, products] = await Promise.all([
    backendRequest<{ sellDateId: string | null }>(`/api/orders/${encodeURIComponent(orderId)}`),
    backendRequest<{ order: string; quantity: number | null; unityPrice: string | number | null }[]>("/api/order-products"),
  ]);
  let changeValue: number | null = null;
  if (order.sellDateId !== null) {
    const sellDate = await backendRequest<{ changeValue: string | null }>(`/api/sell-dates/${encodeURIComponent(order.sellDateId)}`);
    changeValue = sellDate.changeValue === null ? null : Number(sellDate.changeValue);
    if (changeValue !== null && !Number.isFinite(changeValue)) throw new Error("The sell date has an invalid exchange rate.");
  }
  const subtotal = products.filter((row) => row.order === orderId).reduce((sum, row) => {
    const lineTotal = Number(row.quantity) * Number(row.unityPrice);
    if (!Number.isFinite(lineTotal)) throw new Error(`Order ${orderId} contains an invalid product price or quantity.`);
    return sum + lineTotal;
  }, 0);
  await backendRequest(`/api/orders/${encodeURIComponent(orderId)}`, { method: "PUT", body: JSON.stringify({ subtotal: String(subtotal), total: changeValue === null ? null : String(subtotal * changeValue) }) });
}

async function getProductOrderId(productId: string): Promise<string> {
  const product = await backendRequest<{ order: string }>(`/api/order-products/${encodeURIComponent(productId)}`);
  return String(product.order);
}

async function getNextInternalNumber(sellDateId: string): Promise<number> {
  const orders = await backendRequest<{ sellDateId: string | null; internalNumber: number | null }[]>("/api/orders");
  const latest = Math.max(0, ...orders.filter((order) => order.sellDateId === sellDateId).map((order) => order.internalNumber ?? 0));
  if (!Number.isInteger(latest) || latest < 0) throw new Error("The latest order number is invalid.");
  return latest + 1;
}

export async function createEmptySalesOrder(clientId: string, sellDateId: string): Promise<string> {
  if (!/^[1-9]\d*$/.test(clientId.trim())) throw new Error("The client id must be a positive integer.");
  if (!/^[1-9]\d*$/.test(sellDateId.trim())) throw new Error("The sell date id must be a positive integer.");
  const existingOrders = await backendRequest<{ clientId: string; sellDateId: string | null }[]>("/api/orders");
  const duplicate = existingOrders.some((order) =>
    order.clientId === clientId.trim() &&
    order.sellDateId !== null &&
    order.sellDateId === sellDateId.trim()
  );
  if (duplicate) {
    throw new Error("Este cliente ya tiene un pedido en esta fecha de venta.");
  }
  const internalNumber = await getNextInternalNumber(sellDateId);
  const order = await backendRequest<{ id: string }>("/api/orders", {
    method: "POST",
    body: JSON.stringify({
      clientId: clientId.trim(),
      sellDateId: sellDateId.trim(),
      internalNumber,
      subtotal: "0",
      total: "0",
      payed: "0",
    }),
  });
  return String(order.id);
}

export type SellDateProductLine = {
  clientId: string;
  productName: string;
  quantity: number | null;
  unitPrice: number | null;
  status: "NORMAL" | "CANCELADO" | "ACTUALIZADO";
};

/** Every product line of a sell date, with the client it belongs to. */
export async function getProductLinesForSellDate(sellDateId: string): Promise<SellDateProductLine[]> {
  const [orders, products] = await Promise.all([
    backendRequest<{ id: string; clientId: string; sellDateId: string | null }[]>("/api/orders"),
    backendRequest<OrderProductRow[]>("/api/order-products"),
  ]);
  const clientByOrder = new Map(orders
    .filter((order) => order.sellDateId === sellDateId)
    .map((order) => [String(order.id), String(order.clientId)]));
  return products.flatMap((row) => {
    const clientId = clientByOrder.get(String(row.order));
    if (!clientId) return [];
    return [{
      clientId,
      productName: row.productName ?? "",
      quantity: row.quantity,
      unitPrice: row.unityPrice === null ? null : Number(row.unityPrice),
      status: row.status ?? "NORMAL",
    }];
  });
}

export async function addProductToClientOrders(
  sellDateId: string,
  product: NewSalesOrderProduct,
  clients: BulkOrderClient[],
  progress: BulkSaveProgress,
): Promise<{ created: number; updated: number }> {
  if (!clients.length) throw new Error("Add at least one client.");
  if (!/^[1-9]\d*$/.test(sellDateId.trim())) throw new Error("The sell date id must be a positive integer.");
  if (!product.productName.trim() || !Number.isFinite(product.unitPrice) || product.unitPrice < 0) {
    throw new Error("Select a valid product.");
  }
  if (clients.some(({ quantity }) => !Number.isInteger(quantity) || quantity < 0)) {
    throw new Error("Every quantity must be a non-negative whole number.");
  }
  if (clients.some(({ clientId }) => !/^[1-9]\d*$/.test(clientId.trim()))) {
    throw new Error("Every client id must be a positive integer.");
  }

  await resolveUnconfirmedProducts(product, progress);
  await updateStaleTotals(progress);

  const remainingClients = clients.filter(({ clientId }) => !progress.savedClientIds.has(clientId));
  if (remainingClients.length) {
    const orderByClient = new Map<string, string>();
    const allOrders = await backendRequest<{ id: string; clientId: string; sellDateId: string | null }[]>("/api/orders");
    for (const order of allOrders) {
      if (order.sellDateId === sellDateId.trim()) {
        orderByClient.set(order.clientId, order.id);
      }
    }
    const missingClients = remainingClients.filter(({ clientId }) => !orderByClient.has(clientId));
    let nextNumber = await getNextInternalNumber(sellDateId);

    for (const client of missingClients) {
      const created = await backendRequest<{ id: string }>("/api/orders", {
        method: "POST",
        body: JSON.stringify({
          clientId: client.clientId.trim(),
          sellDateId: sellDateId.trim(),
          internalNumber: nextNumber++,
          subtotal: "0",
          total: "0",
          payed: "0",
        }),
      });
      orderByClient.set(client.clientId.trim(), created.id);
      progress.createdClientIds.add(client.clientId);
    }

    const previousProducts = await backendRequest<OrderProductRow[]>("/api/order-products");
    const previousProductIds = new Set(previousProducts.map((row) => String(row.id)));
    for (const client of remainingClients) {
      const foundOrderId = orderByClient.get(client.clientId.trim());
      if (!foundOrderId) throw new Error(`Couldn't find or create an order for client ${client.clientId}.`);
      const orderId = String(foundOrderId);
      const existingLine = findMatchingLine(previousProducts, orderId, product);
      let path = "/api/order-products";
      let request: RequestInit;
      let change: UnconfirmedProduct;
      if (existingLine) {
        path += `/${encodeURIComponent(String(existingLine.id))}`;
        // Read it again: the list may be old by the time a long save reaches this client.
        const current = await backendRequest<OrderProductRow>(path);
        const quantity = (current.quantity ?? 0) + client.quantity;
        request = { method: "PUT", body: JSON.stringify({ quantity }) };
        change = { orderId, productId: String(existingLine.id), expectedQuantity: quantity };
      } else {
        request = {
          method: "POST",
          body: JSON.stringify({
            order: orderId,
            productName: product.productName.trim(),
            quantity: client.quantity,
            unityPrice: String(product.unitPrice),
          }),
        };
        change = { orderId, previousProductIds };
      }
      progress.unconfirmed.set(client.clientId, change);
      try {
        await backendRequest(path, request);
      } catch (error) {
        // The server answered, so we can check now. If it didn't, the check waits for the retry.
        if (error instanceof BackendError) {
          await resolveUnconfirmedProducts(product, progress).catch(() => undefined);
        }
        throw error;
      }
      progress.unconfirmed.delete(client.clientId);
      progress.savedClientIds.add(client.clientId);
      progress.staleTotalOrderIds.add(orderId);
      await updateStaleTotals(progress);
    }
  }

  const created = clients.filter(({ clientId }) => progress.createdClientIds.has(clientId)).length;
  return { created, updated: clients.length - created };
}

function mapSalesOrderProduct(
  product: SalesOrderProductRecord,
): SalesOrderProduct {
  const unitPrice =
    product.unity_price === null ? null : Number(product.unity_price);
  if (unitPrice !== null && !Number.isFinite(unitPrice)) {
    throw new Error(`Product ${product.id} has an invalid unit price.`);
  }
  if (
    product.quantity !== null &&
    (!Number.isFinite(product.quantity) || !Number.isInteger(product.quantity))
  ) {
    throw new Error(`Product ${product.id} has an invalid quantity.`);
  }

  return {
    id: String(product.id),
    productName: product.product_name,
    quantity: product.quantity,
    unitPrice,
    status: product.status ?? "NORMAL",
  };
}

export async function createOrders(orders: NewOrder[]): Promise<void> {
  if (orders.length === 0) return;

  for (const { products, ...order } of orders) {
    const createdOrder = await backendRequest<{ id: string }>("/api/orders", { method: "POST", body: JSON.stringify({ clientId: order.client_id, sellDateId: order.sell_date_id, internalNumber: order.internal_number }) });
    for (const product of products) await backendRequest("/api/order-products", { method: "POST", body: JSON.stringify({ order: createdOrder.id, productName: product.product_name, quantity: product.quantity, unityPrice: String(product.unity_price) }) });
  }
}

export async function getSalesOrdersForSellDate(
  sellDateId: string,
): Promise<SalesOrder[]> {
  type OrderRow = { id: string; clientId: string; sellDateId: string | null; internalNumber: number | null; total: string | null; comments: string; payedCheck: boolean; favorCredited: string; favorAvailable: string };
  type PaymentRow = { order: string | null; amount: string | null };
  type ClientRow = { id: string; name: string };
  const [allOrders, payments, clients] = await Promise.all([
    backendRequest<OrderRow[]>("/api/orders"),
    backendRequest<PaymentRow[]>("/api/payments"),
    backendRequest<ClientRow[]>("/api/clients"),
  ]);
  const orderRecords = allOrders.filter((order) => order.sellDateId === sellDateId);
  const clientsById = new Map(clients.map((client) => [client.id, client.name]));
  const paymentsByOrder = new Map<string, PaymentRow[]>();
  for (const payment of payments) {
    if (!payment.order) continue;
    const current = paymentsByOrder.get(payment.order) ?? [];
    current.push(payment);
    paymentsByOrder.set(payment.order, current);
  }
  return orderRecords.sort((a, b) => (a.internalNumber ?? 0) - (b.internalNumber ?? 0)).map((order) => {
    const total = order.total === null ? null : Number(order.total);
    const paidAmount = (paymentsByOrder.get(order.id) ?? []).reduce((sum, payment) => {
      const amount = payment.amount === null ? 0 : Number(payment.amount);
      if (!Number.isFinite(amount)) {
        throw new Error(`Order ${order.internalNumber ?? order.id} has an invalid payment amount.`);
      }
      return sum + amount;
    }, 0);
    const payed = Math.round((paidAmount + Number.EPSILON) * 100) / 100;
    if (total !== null && !Number.isFinite(total)) {
      throw new Error(`Order ${order.internalNumber ?? order.id} has an invalid total.`);
    }
    if (!Number.isFinite(payed)) {
      throw new Error(`Order ${order.internalNumber ?? order.id} has an invalid paid amount.`);
    }

    return {
      id: String(order.id),
      clientId: order.clientId,
      internalNumber: order.internalNumber,
      clientName: clientsById.get(order.clientId) ?? null,
      total,
      payed,
      comments: order.comments,
      payedCheck: order.payedCheck ?? false,
      favorCredited: Number(order.favorCredited),
      favorAvailable: Number(order.favorAvailable),
    };
  });
}

export async function updateSalesOrderPayedCheck(
  orderId: string,
  payedCheck: boolean,
): Promise<void> {
  await backendRequest(`/api/orders/${encodeURIComponent(orderId)}`, {
    method: "PUT",
    body: JSON.stringify({ payedCheck }),
  });
}

export async function getSalesOrderById(orderId: string): Promise<SalesOrder> {
  type OrderRow = {
    id: string;
    clientId: string;
    sellDateId: string | null;
    internalNumber: number | null;
    total: string | null;
    payed: string | number;
    comments: string;
    payedCheck: boolean;
    favorCredited: string;
    favorAvailable: string;
  };
  const order = await backendRequest<OrderRow>(`/api/orders/${encodeURIComponent(orderId)}`);
  const total = order.total === null ? null : Number(order.total);
  if (total !== null && !Number.isFinite(total)) {
    throw new Error(`Order ${order.internalNumber ?? order.id} has an invalid total.`);
  }
  return {
    id: String(order.id),
    clientId: String(order.clientId),
    internalNumber: order.internalNumber,
    clientName: null,
    total,
    payed: Number(order.payed),
    comments: order.comments,
    payedCheck: order.payedCheck ?? false,
    favorCredited: Number(order.favorCredited),
    favorAvailable: Number(order.favorAvailable),
  };
}

export async function updateSalesOrderComments(
  orderId: string,
  comments: string | null,
): Promise<void> {
  await backendRequest(`/api/orders/${encodeURIComponent(orderId)}`, {
    method: "PUT",
    body: JSON.stringify({ comments: comments ?? "" }),
  });
}

export async function getSalesOrderProducts(
  orderId: string,
): Promise<SalesOrderProduct[]> {
  const products = await backendRequest<{ id: string; order: string; productName: string | null; quantity: number | null; unityPrice: string | number | null; status?: "NORMAL" | "CANCELADO" | "ACTUALIZADO" | null }[]>("/api/order-products");
  return products.filter((product) => product.order === orderId).map((product) => mapSalesOrderProduct({
    id: product.id, product_name: product.productName, quantity: product.quantity, unity_price: product.unityPrice, status: product.status,
  }))
    .sort((first, second) => Number(first.id) - Number(second.id));
}

export async function getOrderResumeData(orderId: string): Promise<OrderResumeData> {
  type OrderRow = { id: string; clientId: string; sellDateId: string | null; internalNumber: number | null; total: string | null; payedCheck: boolean };
  type ClientRow = { id: string; name: string };
  type SellDateRow = { id: string; date: string; changeValue: string | null };

  const order = await backendRequest<OrderRow>(`/api/orders/${encodeURIComponent(orderId)}`);
  if (!order) throw new Error("Couldn't find the payment's order.");

  const [clients, sellDates, products] = await Promise.all([
    backendRequest<ClientRow[]>("/api/clients"),
    order.sellDateId === null
      ? Promise.resolve([] as SellDateRow[])
      : backendRequest<SellDateRow[]>(`/api/sell-dates`),
    getSalesOrderProducts(orderId),
  ]);
  const client = clients.find((row) => row.id === order.clientId);
  const sellDate = sellDates.find((row) => row.id === order.sellDateId);
  if (!sellDate) throw new Error("The order doesn't have a valid sell date.");

  const total = order.total === null ? null : Number(order.total);
  const changeValue = sellDate.changeValue === null ? null : Number(sellDate.changeValue);
  if (total !== null && !Number.isFinite(total)) throw new Error("The order has an invalid total.");
  if (changeValue !== null && !Number.isFinite(changeValue)) throw new Error("The sell date has an invalid change value.");

  return {
    clientId: order.clientId,
    clientName: client?.name ?? null,
    internalNumber: order.internalNumber,
    sellDate: sellDate.date,
    changeValue,
    total,
    payedCheck: order.payedCheck ?? false,
    products,
  };
}

export async function createSalesOrderProduct(
  orderId: string,
  productName: string,
  quantity: number,
  unitPrice: number,
): Promise<SalesOrderProduct> {
  const [createdProduct] = await createSalesOrderProducts(orderId, [
    { productName, quantity, unitPrice },
  ]);
  if (!createdProduct) {
    throw new Error("The backend didn't return the inserted product.");
  }
  return createdProduct;
}

export async function createSalesOrderProducts(
  orderId: string,
  products: NewSalesOrderProduct[],
): Promise<SalesOrderProduct[]> {
  if (products.length === 0) {
    throw new Error("Add at least one product.");
  }

  const rows = products.map(({ productName, quantity, unitPrice }) => {
    const trimmedProductName = productName.trim();
    if (!trimmedProductName) {
      throw new Error("Product name is required.");
    }
    if (!Number.isInteger(quantity) || quantity < 0) {
      throw new Error("Quantity must be a non-negative whole number.");
    }
    if (!Number.isFinite(unitPrice) || unitPrice < 0) {
      throw new Error("Unit price must be a valid non-negative number.");
    }
    return { order: orderId, productName: trimmedProductName, quantity, unityPrice: String(unitPrice) };
  });
  const data = await Promise.all(rows.map((row) => backendRequest<{ id: string; productName: string | null; quantity: number | null; unityPrice: string | null }>("/api/order-products", { method: "POST", body: JSON.stringify(row) })));

  await updateOrderTotals(orderId);

  return data.map((row) => mapSalesOrderProduct({ id: row.id, product_name: row.productName, quantity: row.quantity, unity_price: row.unityPrice }));
}

export async function deleteSalesOrderProduct(
  productId: string,
): Promise<void> {
  const orderId = await getProductOrderId(productId);
  await backendRequest<void>(`/api/order-products/${encodeURIComponent(productId)}`, { method: "DELETE" });
  await updateOrderTotals(orderId);
}

export async function updateSalesOrderProductQuantity(
  productId: string,
  quantity: number,
): Promise<void> {
  if (!Number.isInteger(quantity) || quantity < 0) {
    throw new Error("Quantity must be a non-negative whole number.");
  }

  const orderId = await getProductOrderId(productId);

  await backendRequest(`/api/order-products/${encodeURIComponent(productId)}`, { method: "PUT", body: JSON.stringify({ quantity }) });
  await updateOrderTotals(orderId);
}

export async function updateSalesOrderProductStatus(
  productId: string,
  status: "NORMAL" | "CANCELADO" | "ACTUALIZADO",
): Promise<void> {
  await backendRequest(`/api/order-products/${encodeURIComponent(productId)}`, {
    method: "PUT",
    body: JSON.stringify({ status }),
  });
  const orderId = await getProductOrderId(productId);
  await updateOrderTotals(orderId);
}

export async function getOrderCountForSellDate(
  sellDateId: string,
): Promise<number> {
  const orders = await backendRequest<{ sellDateId: string | null }[]>("/api/orders");
  return orders.filter((order) => order.sellDateId === sellDateId).length;
}

export async function getOrdersForSellDate(
  sellDateId: string,
): Promise<OrderClient[]> {
  type OrderRow = {
    id: string;
    clientId: string;
    sellDateId: string | null;
    internalNumber: number | null;
    total: string | null;
  };
  type ClientRow = { id: string; name: string };

  const [orders, clients] = await Promise.all([
    backendRequest<OrderRow[]>("/api/orders"),
    backendRequest<ClientRow[]>("/api/clients"),
  ]);
  const clientsById = new Map(clients.map((client) => [client.id, client.name]));

  return orders
    .filter((order) => order.sellDateId === sellDateId)
    .sort((first, second) => (first.internalNumber ?? 0) - (second.internalNumber ?? 0))
    .map((order) => {
      const amount = order.total === null ? 0 : Number(order.total);
      if (!Number.isFinite(amount)) {
        throw new Error(`Order ${order.internalNumber ?? order.id} has an invalid total.`);
      }
      return {
        id: String(order.id),
        clientName: clientsById.get(order.clientId) ?? "Unknown client",
        amount,
      };
    });
}
