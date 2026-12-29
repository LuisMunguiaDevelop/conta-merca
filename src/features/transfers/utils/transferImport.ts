import type { NewTransfer } from "../types";

export type RawCell = string | number | Date | null | undefined;

export type ManualTransferRow = {
  id: string;
  date: string;
  description: string;
  amount: string;
  charge: string;
  balance: string;
};

export function createManualTransferRow(): ManualTransferRow {
  return {
    id: `manual-${Date.now()}-${Math.random()}`,
    date: "",
    description: "",
    amount: "",
    charge: "",
    balance: "",
  };
}

function cellText(value: RawCell) {
  if (value instanceof Date) return value.toISOString();
  return String(value ?? "").trim();
}

function normalizeHeader(value: RawCell) {
  return cellText(value)
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .toLocaleUpperCase();
}

function parseTransferDate(value: RawCell): string {
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    return value.toISOString();
  }
  if (typeof value === "number" && Number.isFinite(value)) {
    const date = new Date(Date.UTC(1899, 11, 30) + value * 86_400_000);
    if (!Number.isNaN(date.getTime())) return date.toISOString();
  }

  const text = cellText(value);
  const spanishDate = text.match(
    /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})(?:\s+(\d{1,2}):(\d{2})(?::(\d{2}))?)?$/,
  );
  if (spanishDate) {
    const [, day, month, year, hour = "0", minute = "0", second = "0"] = spanishDate;
    const date = new Date(Date.UTC(+year, +month - 1, +day, +hour, +minute, +second));
    if (
      date.getUTCFullYear() !== +year ||
      date.getUTCMonth() !== +month - 1 ||
      date.getUTCDate() !== +day
    ) {
      throw new Error(`Fecha inválida: ${text}`);
    }
    return date.toISOString();
  }

  const date = new Date(text);
  if (Number.isNaN(date.getTime())) throw new Error(`Fecha inválida: ${text || "(vacía)"}`);
  return date.toISOString();
}

function parseAmount(value: RawCell): number {
  const text = cellText(value)
    .replace(/[\s$,]/g, "")
    .replace(/^\((.*)\)$/, "-$1");
  if (!text || !/\d/.test(text)) return 0;
  const amount = Number(text);
  if (!Number.isFinite(amount)) return 0;
  return Math.round((Math.abs(amount) + Number.EPSILON) * 100) / 100;
}

export function rowsToTransfers(rows: RawCell[][]): NewTransfer[] {
  const nonEmptyRows = rows.filter((row) => row.some((cell) => cellText(cell) !== ""));
  if (nonEmptyRows.length === 0) throw new Error("No se encontraron filas de transferencias.");

  const requiredHeaders = ["FECHA", "DESCRIPCION", "ABONO", "CARGO"];
  const headerRowIndex = nonEmptyRows.findIndex((row) => {
    const headers = row.map(normalizeHeader);
    return requiredHeaders.every((header) => headers.includes(header));
  });
  const hasPartialHeader = nonEmptyRows.some((row) =>
    row.map(normalizeHeader).some((header) => requiredHeaders.includes(header)),
  );

  let dataRows = nonEmptyRows;
  let columnIndexes = { date: 0, description: 1, amount: 2, charge: 3 };
  if (headerRowIndex >= 0) {
    const headers = nonEmptyRows[headerRowIndex].map(normalizeHeader);
    columnIndexes = {
      date: headers.indexOf("FECHA"),
      description: headers.indexOf("DESCRIPCION"),
      amount: headers.indexOf("ABONO"),
      charge: headers.indexOf("CARGO"),
    };
    dataRows = nonEmptyRows.slice(headerRowIndex + 1);
  } else if (hasPartialHeader) {
    throw new Error("El estado de cuenta debe incluir las columnas FECHA, DESCRIPCION, ABONO y CARGO.");
  }

  if (dataRows.length === 0) throw new Error("No se encontraron filas de transferencias debajo de los encabezados.");
  return dataRows
    .map((row) => {
      const headers = row.map(normalizeHeader);
      if (requiredHeaders.every((header) => headers.includes(header))) return null;
      return {
        date: parseTransferDate(row[columnIndexes.date]),
        description: cellText(row[columnIndexes.description]),
        amount: parseAmount(row[columnIndexes.amount]),
        charge: parseAmount(row[columnIndexes.charge]),
      };
    })
    .filter((transfer): transfer is NewTransfer => transfer !== null);
}

export async function parseTransferFile(file: File): Promise<NewTransfer[]> {
  const lowerName = file.name.toLocaleLowerCase();
  if (lowerName.endsWith(".xlsx")) {
    const { readSheet } = await import("read-excel-file/browser");
    const rows = await readSheet(file, 1);
    return rowsToTransfers(rows as RawCell[][]);
  }
  if (!lowerName.endsWith(".xml")) {
    throw new Error("Selecciona un archivo .xlsx o .xml.");
  }

  const xmlText = await file.text();
  const document = new DOMParser().parseFromString(xmlText, "application/xml");
  if (document.querySelector("parsererror")) throw new Error("El archivo XML no es válido.");

  const rowElements = Array.from(document.getElementsByTagName("*")).filter(
    (element) => element.localName === "Row",
  );
  const rows = rowElements.map((row) =>
    Array.from(row.children)
      .filter((cell) => cell.localName === "Cell")
      .map((cell) => {
        const data = Array.from(cell.getElementsByTagName("*")).find(
          (element) => element.localName === "Data",
        );
        return data?.textContent?.trim() ?? "";
      }),
  );
  return rowsToTransfers(rows);
}

export function normalizeTransferHeader(value: RawCell) {
  return normalizeHeader(value);
}
