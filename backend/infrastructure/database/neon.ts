import { Pool } from "@neondatabase/serverless";
import { env } from "../../config/env.js";

export const neonPool = new Pool({
  connectionString: env.databaseUrl,
});
