import { neonPool } from "../infrastructure/database/neon.js";

try {
  const result = await neonPool.query("SELECT 1 AS ok");
  console.log(result.rows[0]);
} catch (error) {
  console.error("Neon connection failed.");
  console.error(error);
  process.exitCode = 1;
} finally {
  await neonPool.end();
}
