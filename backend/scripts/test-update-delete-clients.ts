import { ClientService } from "../core/services/client.service.js";
import { NeonClientRepository } from "../infrastructure/database/client.repository.js";
import { neonPool } from "../infrastructure/database/neon.js";

const service = new ClientService(new NeonClientRepository());
const testName = `Cliente temporal ${Date.now()}`;
let temporaryId: string | null = null;

try {
  const inserted = await service.insertClient({
    name: testName,
    phone: "555-0200",
    favorBalance: "10.00",
  });
  temporaryId = inserted.id;
  console.log("Insert for update/delete test:", inserted);

  const updated = await service.updateClient(inserted.id, {
    name: `${testName} actualizado`,
    phone: "555-0201",
    favorBalance: "25.50",
  });

  if (!updated) {
    throw new Error("Update test: client was not found.");
  }

  console.log("Update result:", updated);
  if (
    updated.name !== `${testName} actualizado`
    || updated.phone !== "555-0201"
    || updated.favorBalance !== "25.50"
  ) {
    throw new Error("Update test: returned values do not match.");
  }

  const deleted = await service.deleteClient(inserted.id);
  if (!deleted) {
    throw new Error("Delete test: client was not deleted.");
  }
  temporaryId = null;

  console.log("Delete result: client removed.");

  const found = await service.getClientById(inserted.id);
  if (found !== null) {
    throw new Error("Delete test: client still exists.");
  }

  const missingUpdate = await service.updateClient(inserted.id, {
    name: "No debe existir",
    phone: "555-9999",
    favorBalance: "1.00",
  });
  if (missingUpdate !== null) {
    throw new Error("Update test: unexpected result for missing client.");
  }

  console.log("Delete verification: client is absent.");
  console.log("Missing update verification: null returned.");
} catch (error) {
  console.error(error);
  process.exitCode = 1;
} finally {
  if (temporaryId) {
    await neonPool.query("DELETE FROM public.clients WHERE id = $1", [
      temporaryId,
    ]);
    console.log("Test cleanup: temporary client removed.");
  }
  await neonPool.end();
}
