import { ClientService } from "../core/services/client.service.js";
import { NeonClientRepository } from "../infrastructure/database/client.repository.js";
import { neonPool } from "../infrastructure/database/neon.js";

const service = new ClientService(new NeonClientRepository());

try {
  const clients = await service.getClients();
  console.log("Get all clients:", clients);
  console.log(`Get verification: ${clients.length} clients returned.`);
} catch (error) {
  console.error(error);
  process.exitCode = 1;
} finally {
  await neonPool.end();
}
