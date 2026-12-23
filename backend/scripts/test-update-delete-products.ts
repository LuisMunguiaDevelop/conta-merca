import { ProductService } from "../core/services/product.service.js";
import { NeonProductRepository } from "../infrastructure/database/product.repository.js";
import { neonPool } from "../infrastructure/database/neon.js";

const service = new ProductService(new NeonProductRepository());
const testName = `Producto temporal ${Date.now()}`;

try {
  const inserted = await service.insertProduct({
    name: testName,
    unitPrice: "10.00",
  });
  console.log("Insert for update/delete test:", inserted);

  const updated = await service.updateProduct(inserted.id, {
    name: `${testName} actualizado`,
    unitPrice: "25.50",
  });

  if (!updated) {
    throw new Error("Update test: product was not found.");
  }

  console.log("Update result:", updated);

  if (updated.name !== `${testName} actualizado` || updated.unitPrice !== "25.50") {
    throw new Error("Update test: returned values do not match.");
  }

  const deleted = await service.deleteProduct(inserted.id);

  if (!deleted) {
    throw new Error("Delete test: product was not deleted.");
  }

  console.log("Delete result: product removed.");

  const products = await service.getProducts();
  const stillExists = products.some((product) => product.id === inserted.id);

  if (stillExists) {
    throw new Error("Delete test: product still appears in the list.");
  }

  console.log("Delete verification: product is absent from the list.");

  const missingUpdate = await service.updateProduct(inserted.id, {
    name: "No debe existir",
    unitPrice: "1.00",
  });

  if (missingUpdate !== null) {
    throw new Error("Update test: unexpected result for missing product.");
  }

  console.log("Missing update verification: null returned.");
} catch (error) {
  console.error(error);
  process.exitCode = 1;
} finally {
  await neonPool.end();
}
