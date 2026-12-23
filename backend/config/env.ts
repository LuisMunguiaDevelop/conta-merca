import { config } from "dotenv";
import { resolve } from "node:path";

config({ path: resolve(process.cwd(), ".env.local") });
config({ path: resolve(process.cwd(), ".env") });
config({ path: resolve(process.cwd(), "..", ".env.local") });
config({ path: resolve(process.cwd(), "..", ".env") });

function required(name: "DATABASE_URL"): string {
  const value = process.env[name]?.trim();

  if (!value) {
    throw new Error(
      `Missing ${name}. Copy .env.example to .env.local and paste the Neon connection string.`,
    );
  }

  return value;
}

export const env = {
  databaseUrl: required("DATABASE_URL"),
  host: process.env.BACKEND_HOST?.trim() || "127.0.0.1",
  port: Number(process.env.BACKEND_PORT || 8787),
  authRequired: process.env.AUTH_REQUIRED?.trim().toLowerCase() !== "false",
  frontendOrigins: (process.env.FRONTEND_ORIGINS || process.env.FRONTEND_ORIGIN || "http://localhost:1420,http://127.0.0.1:1420")
    .split(",").map((origin) => origin.trim()).filter(Boolean),
};
