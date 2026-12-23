import type {
  CreateProductInput,
  Product,
  UpdateProductInput,
} from "../../core/entities/product.js";
import type { ProductRepository } from "../../core/ports/product.repository.js";
import { neonPool } from "./neon.js";

type ProductRow = {
  id: string | number;
  name: string;
  unit_price: string | number;
};

export class NeonProductRepository implements ProductRepository {
  async findById(id: string): Promise<Product | null> {
    const result = await neonPool.query<ProductRow>(
      "SELECT id, name, unit_price FROM public.products WHERE id = $1", [id],
    );
    const row = result.rows[0];
    return row ? { id: String(row.id), name: row.name, unitPrice: String(row.unit_price) } : null;
  }

  async findAll(): Promise<Product[]> {
    const result = await neonPool.query<ProductRow>(
      `SELECT id, name, unit_price
       FROM public.products
       ORDER BY id`,
    );

    return result.rows.map((row) => ({
      id: String(row.id),
      name: row.name,
      unitPrice: String(row.unit_price),
    }));
  }

  async insert(product: CreateProductInput): Promise<Product> {
    const result = await neonPool.query<ProductRow>(
      `INSERT INTO public.products (name, unit_price)
       VALUES ($1, $2)
       RETURNING id, name, unit_price`,
      [product.name, product.unitPrice],
    );

    const row = result.rows[0];

    if (!row) {
      throw new Error("The product insert did not return a record.");
    }

    return {
      id: String(row.id),
      name: row.name,
      unitPrice: String(row.unit_price),
    };
  }

  async update(
    id: string,
    product: UpdateProductInput,
  ): Promise<Product | null> {
    const result = await neonPool.query<ProductRow>(
      `UPDATE public.products
       SET name = $2, unit_price = $3
       WHERE id = $1
       RETURNING id, name, unit_price`,
      [id, product.name, product.unitPrice],
    );

    const row = result.rows[0];

    if (!row) {
      return null;
    }

    return {
      id: String(row.id),
      name: row.name,
      unitPrice: String(row.unit_price),
    };
  }

  async delete(id: string): Promise<boolean> {
    const result = await neonPool.query(
      "DELETE FROM public.products WHERE id = $1",
      [id],
    );

    return (result.rowCount ?? 0) > 0;
  }
}
