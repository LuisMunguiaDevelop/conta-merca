import { ProductService } from "../core/services/product.service.js";
import { NeonProductRepository } from "../infrastructure/database/product.repository.js";
import { neonPool } from "../infrastructure/database/neon.js";

const service = new ProductService(new NeonProductRepository());
const testName = `Producto de prueba ${Date.now()}`;

try {
  const inserted = await service.insertProduct({
    name: testName,
    unitPrice: "19.99",
  });
  console.log("Insert result:", inserted);

  const products = await service.getProducts();
  const insertedInList = products.some(
    (product) => product.id === inserted.id,
  );

  if (!insertedInList) {
    throw new Error("The inserted product was not returned by getProducts.");
  }

  console.log("Get result:", products);
  console.log("Get verification: inserted product was found.");

  await neonPool.query("DELETE FROM public.productos WHERE id = $1", [
    inserted.id,
  ]);
  console.log("Test cleanup: temporary product removed.");
} catch (error) {
  console.error(error);
  process.exitCode = 1;
} finally {
  await neonPool.end();
}
