import { ProductService } from "../core/services/product.service.js";
import { NeonProductRepository } from "../infrastructure/database/product.repository.js";
import { neonPool } from "../infrastructure/database/neon.js";

const service = new ProductService(new NeonProductRepository());

try {
  const products = await service.getProducts();
  console.log("Get all products:", products);
  console.log(`Get verification: ${products.length} products returned.`);
} catch (error) {
  console.error(error);
  process.exitCode = 1;
} finally {
  await neonPool.end();
}
