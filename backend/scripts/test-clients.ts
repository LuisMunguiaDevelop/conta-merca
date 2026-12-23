import { ClientService } from "../core/services/client.service.js";
import { NeonClientRepository } from "../infrastructure/database/client.repository.js";
import { neonPool } from "../infrastructure/database/neon.js";

const service = new ClientService(new NeonClientRepository());
const testName = `Cliente temporal ${Date.now()}`;
let temporaryId: string | null = null;

try {
  const inserted = await service.insertClient({
    name: testName,
    phone: "555-0100",
    favorBalance: "125.50",
  });
  temporaryId = inserted.id;
  console.log("Insert result:", inserted);

  const found = await service.getClientById(inserted.id);
  if (!found || found.id !== inserted.id) {
    throw new Error("The inserted client was not returned by getClientById.");
  }

  const clients = await service.getClients();
  if (!clients.some((client) => client.id === inserted.id)) {
    throw new Error("The inserted client was not returned by getClients.");
  }

  console.log("Get result:", found);
  console.log("Get verification: inserted client was found.");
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
