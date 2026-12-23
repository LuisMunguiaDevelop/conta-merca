import { createHash } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { neonPool } from "./neon.js";

const migrationsDirectory = resolve(process.cwd(), "migrations");

type MigrationRecord = {
  name: string;
  checksum: string;
};

async function ensureMigrationTable(): Promise<void> {
  await neonPool.query(`
    CREATE TABLE IF NOT EXISTS public.schema_migrations (
      name TEXT PRIMARY KEY,
      checksum TEXT NOT NULL,
      applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);
}

export async function runMigrations(): Promise<string[]> {
  await ensureMigrationTable();

  const files = (await readdir(migrationsDirectory))
    .filter((file) => /^\d+_.+\.sql$/.test(file))
    .sort((left, right) => left.localeCompare(right));

  const applied = await neonPool.query<MigrationRecord>(
    "SELECT name, checksum FROM public.schema_migrations",
  );
  const appliedByName = new Map(
    applied.rows.map((record) => [record.name, record.checksum]),
  );
  const newlyApplied: string[] = [];

  for (const file of files) {
    const fullPath = resolve(migrationsDirectory, file);
    const sql = await readFile(fullPath, "utf8");
    const checksum = createHash("sha256").update(sql).digest("hex");
    const previousChecksum = appliedByName.get(file);

    if (previousChecksum) {
      if (previousChecksum !== checksum) {
        throw new Error(`Migration checksum mismatch: ${file}`);
      }
      continue;
    }

    const client = await neonPool.connect();

    try {
      await client.query("BEGIN");
      await client.query(sql);
      await client.query(
        `INSERT INTO public.schema_migrations (name, checksum)
         VALUES ($1, $2)`,
        [file, checksum],
      );
      await client.query("COMMIT");
      appliedByName.set(file, checksum);
      newlyApplied.push(file);
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  }

  return newlyApplied;
}

const isDirectExecution =
  process.argv[1] !== undefined &&
  pathToFileURL(resolve(process.argv[1])).href === import.meta.url;

if (isDirectExecution) {
  runMigrations()
    .then(async (migrations) => {
      console.log(
        migrations.length === 0
          ? "Database is up to date."
          : `Applied migrations: ${migrations.join(", ")}`,
      );
    })
    .catch((error: unknown) => {
      console.error(error);
      process.exitCode = 1;
    })
    .finally(async () => {
      await neonPool.end();
    });
}
