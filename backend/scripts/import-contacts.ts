import { readFile } from "node:fs/promises";
import { ClientService } from "../core/services/client.service.js";
import { NeonClientRepository } from "../infrastructure/database/client.repository.js";
import { neonPool } from "../infrastructure/database/neon.js";

type CsvRow = Record<string, string>;

function parseCsv(input: string): CsvRow[] {
  const text = input.replace(/^\uFEFF/, "");
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;

  for (let index = 0; index < text.length; index += 1) {
    const char = text[index];
    if (char === '"' ) {
      if (quoted && text[index + 1] === '"') {
        field += '"';
        index += 1;
      } else {
        quoted = !quoted;
      }
    } else if (char === "," && !quoted) {
      row.push(field);
      field = "";
    } else if ((char === "\n" || char === "\r") && !quoted) {
      if (char === "\r" && text[index + 1] === "\n") index += 1;
      row.push(field);
      if (row.some((value) => value.trim())) rows.push(row);
      row = [];
      field = "";
    } else {
      field += char;
    }
  }

  if (field || row.length) {
    row.push(field);
    if (row.some((value) => value.trim())) rows.push(row);
  }

  if (!rows.length) return [];
  const headers = rows[0].map((header) => header.trim());
  return rows.slice(1).map((values) =>
    Object.fromEntries(headers.map((header, index) => [header, (values[index] ?? "").trim()])),
  );
}

function normalizeName(row: CsvRow): string {
  const parts = [
    row["Name Prefix"],
    row["First Name"],
    row["Middle Name"],
    row["Last Name"],
    row["Name Suffix"],
  ].filter((value) => value && value.trim());
  return [...new Set(parts.map((value) => value.trim()))].join(" ").replace(/\s+/g, " ").trim();
}

function normalizePhone(value: string): string {
  const first = value
    .split(/\s*:::\s*|[\n\r;,]/)
    .map((part) => part.trim())
    .find(Boolean);
  return first ? first.replace(/[^\d+]/g, "") : "";
}

function normalizeKey(value: string): string {
  return value.normalize("NFKC").replace(/\s+/g, " ").trim().toLocaleLowerCase("es-MX");
}

const [csvPath = String.raw`C:\Users\Luis\Downloads\contacts.csv`] = process.argv.slice(2).filter(
  (argument) => argument !== "--apply",
);
const apply = process.argv.includes("--apply");

try {
  const csv = await readFile(csvPath, "utf8");
  const rows = parseCsv(csv);
  const contacts = new Map<string, { name: string; phone: string }>();

  for (const row of rows) {
    const name = normalizeName(row);
    if (!name) continue;
    const phone = normalizePhone(
      `${row["Phone 1 - Value"] ?? ""}\n${row["Phone 2 - Value"] ?? ""}`,
    );
    const key = normalizeKey(name);
    if (!contacts.has(key)) contacts.set(key, { name, phone });
  }

  const service = new ClientService(new NeonClientRepository());
  const existing = await service.getClients();
  const existingNames = new Set(existing.map((client) => normalizeKey(client.name)));
  const existingPhones = new Set(
    existing.map((client) => normalizePhone(client.phone)).filter(Boolean),
  );

  const missing = [...contacts.values()].filter((contact) =>
    !existingNames.has(normalizeKey(contact.name)) &&
    (!contact.phone || !existingPhones.has(contact.phone)),
  );
  const duplicateCount = contacts.size - missing.length;

  console.log(`CSV: ${rows.length} filas`);
  console.log(`Únicos por nombre: ${contacts.size}`);
  console.log(`Ya existentes o duplicados: ${duplicateCount}`);
  console.log(`A agregar: ${missing.length}`);

  if (!apply) {
    console.log("Vista previa: no se modificó la base de datos.");
    console.log("Ejecuta con --apply para importar.");
  } else {
    let inserted = 0;
    for (const contact of missing) {
      await service.insertClient({
        name: contact.name,
        phone: contact.phone,
        favorBalance: "0",
      });
      existingNames.add(normalizeKey(contact.name));
      if (contact.phone) existingPhones.add(contact.phone);
      inserted += 1;
    }
    console.log(`Importación completada: ${inserted} clientes agregados.`);
  }
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
} finally {
  await neonPool.end();
}
