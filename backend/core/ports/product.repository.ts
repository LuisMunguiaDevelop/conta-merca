import type {
  CreateProductInput,
  Product,
  UpdateProductInput,
} from "../entities/product.js";

export interface ProductRepository {
  findAll(): Promise<Product[]>;
  findById(id: string): Promise<Product | null>;
  insert(product: CreateProductInput): Promise<Product>;
  update(id: string, product: UpdateProductInput): Promise<Product | null>;
  delete(id: string): Promise<boolean>;
}
