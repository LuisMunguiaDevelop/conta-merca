import { backendRequest, fromApiRecord, toApiRecord } from "../../../lib/backend";
import type { Product, ProductInput } from "../types";

export async function getProducts(): Promise<Product[]> {
  const rows = await backendRequest<Record<string, unknown>[]>("/api/products");
  return rows.map((row) => {
    const product = fromApiRecord<Product>(row);
    return { ...product, id: Number(product.id), unit_price: Number(product.unit_price) };
  }).sort((a, b) => a.name.localeCompare(b.name));
}

export async function createProduct(input: ProductInput): Promise<Product> {
  const row = await backendRequest<Record<string, unknown>>("/api/products", { method: "POST", body: JSON.stringify(toApiRecord(input)) });
  const product = fromApiRecord<Product>(row);
  return { ...product, id: Number(product.id), unit_price: Number(product.unit_price) };
}

export async function updateProduct(id: number, input: ProductInput): Promise<Product> {
  const row = await backendRequest<Record<string, unknown>>(`/api/products/${id}`, { method: "PUT", body: JSON.stringify(toApiRecord(input)) });
  const product = fromApiRecord<Product>(row);
  return { ...product, id: Number(product.id), unit_price: Number(product.unit_price) };
}
