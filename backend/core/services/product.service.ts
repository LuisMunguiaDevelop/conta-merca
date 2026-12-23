import type {
  CreateProductInput,
  Product,
  UpdateProductInput,
} from "../entities/product.js";
import type { ProductRepository } from "../ports/product.repository.js";

export class ProductService {
  constructor(private readonly productRepository: ProductRepository) {}

  getProducts(): Promise<Product[]> {
    return this.productRepository.findAll();
  }

  getProductById(id: string): Promise<Product | null> {
    if (!id.trim()) throw new Error("Product id is required.");
    return this.productRepository.findById(id.trim());
  }

  insertProduct(input: CreateProductInput): Promise<Product> {
    const validated = this.validateProductInput(input);
    return this.productRepository.insert(validated);
  }

  updateProduct(
    id: string,
    input: UpdateProductInput,
  ): Promise<Product | null> {
    if (!id.trim()) {
      throw new Error("Product id is required.");
    }

    const validated = this.validateProductInput(input);
    return this.productRepository.update(id, validated);
  }

  deleteProduct(id: string): Promise<boolean> {
    if (!id.trim()) {
      throw new Error("Product id is required.");
    }

    return this.productRepository.delete(id);
  }

  private validateProductInput(
    input: CreateProductInput,
  ): CreateProductInput {
    const name = input.name.trim();
    const unitPrice = String(input.unitPrice ?? "").trim();

    if (!name) {
      throw new Error("Product name is required.");
    }

    if (!/^(?:0|[1-9]\d*)(?:\.\d{1,2})?$/.test(unitPrice)) {
      throw new Error("Unit price must be a non-negative numeric value.");
    }

    return { name, unitPrice };
  }
}
