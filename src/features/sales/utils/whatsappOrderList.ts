import type { SellDateProductLine } from "../../orders/api/ordersApi";

export type ListRow = {
  id: string;
  /** Client name as written in the message, including the carrier. */
  name: string;
  quantity: number | null;
  /** Set when the user picks a client, or once a new client has been created. */
  clientId: string | null;
};

export type UnrecognizedLine = { id: string; text: string };

export type ParsedList = {
  productName: string;
  /** Null when the message doesn't include a price. */
  price: number | null;
  rows: ListRow[];
  unrecognized: UnrecognizedLine[];
};

export type ParseResult = { ok: true; list: ParsedList } | { ok: false; error: string };

type NamedRecord = { id: string | number; name: string };

export type RowStatus =
  | { kind: "add"; clientId: string | null }
  | { kind: "no-name" }
  | { kind: "no-quantity"; clientId: string | null }
  | { kind: "repeated"; firstRowId: string; isFirst: boolean }
  | { kind: "ambiguous"; candidateIds: string[] }
  | { kind: "registered"; clientId: string; quantity: number; prices: number[] }
  | { kind: "cancelled"; clientId: string };

const PRICE_PATTERNS = [/\$\s*(\d[\d.,]*)/, /(\d[\d.,]*)\s*\$/];
const QUANTITY_PATTERN = /^(.*\S)\s+[x×]?(\d+)\s*(?:pares|par|piezas?|pzas?|pz)?\.?$/i;
const MESSAGE_PREFIXES = [
  /^\[[^\]]*\d{1,2}:\d{2}[^\]]*\]\s*[^:]+:\s*/,
  /^\d{1,2}\/\d{1,2}\/\d{2,4},?\s+\d{1,2}:\d{2}[^-]*-\s*[^:]+:\s*/,
];

export function normalizeName(value: string) {
  return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\s+/g, " ").trim().toLocaleLowerCase();
}

// "$29" goes first so that "TENIS 574 $29" isn't read as 574.
function findPrice(text: string) {
  return text.match(PRICE_PATTERNS[0]) ?? text.match(PRICE_PATTERNS[1]);
}

function parsePrice(text: string): number | null {
  const match = findPrice(text);
  if (!match) return null;
  let value = match[1].replace(/[.,]+$/, "");
  value = /,\d{1,2}$/.test(value) && !value.includes(".") ? value.replace(",", ".") : value.replace(/,/g, "");
  const price = Number(value);
  return Number.isFinite(price) ? Math.round(price * 100) / 100 : null;
}

function removePrice(text: string) {
  return text.replace(findPrice(text)?.[0] ?? "", " ").replace(/\s+/g, " ").replace(/^[\s\-:]+|[\s\-:]+$/g, "");
}

function hasLetters(text: string) {
  return /\p{L}/u.test(text);
}

function splitLines(text: string) {
  return text
    .normalize("NFC")
    // WhatsApp wraps mentions in invisible direction marks.
    .replace(/\p{Cf}/gu, "")
    .split(/\r?\n/)
    .map((line) => MESSAGE_PREFIXES.reduce((current, prefix) => current.replace(prefix, ""), line.trim()))
    .flatMap((line) => line.split(/(?=@)/))
    .map((line) => line.replace(/\*/g, "").replace(/\s+/g, " ").trim())
    .filter(Boolean);
}

export function parseWhatsAppOrderList(text: string): ParseResult {
  const lines = splitLines(text);
  if (!lines.length) return { ok: false, error: "Pega el mensaje de WhatsApp para poder revisarlo." };
  const firstClient = lines.findIndex((line) => line.startsWith("@"));
  if (firstClient < 0) {
    return { ok: false, error: "No encontramos clientes. Cada cliente debe ir en su renglón y empezar con @." };
  }

  const intro = lines.slice(0, firstClient);
  const pricedIndexes = intro.flatMap((line, index) => parsePrice(line) === null ? [] : [index]);
  if (pricedIndexes.length > 1) {
    return { ok: false, error: "El mensaje trae más de un producto. Pega una lista a la vez." };
  }

  const headerIndex = pricedIndexes[0] ?? 0;
  const header = intro[headerIndex] ?? "";
  const usedIndexes = new Set([headerIndex]);
  let productName = removePrice(header);
  if (!hasLetters(productName) && headerIndex > 0) {
    productName = intro[headerIndex - 1];
    usedIndexes.add(headerIndex - 1);
  }
  if (!hasLetters(productName)) {
    return { ok: false, error: "No encontramos el producto. Debe ir en el primer renglón, antes de los clientes." };
  }

  const rows: ListRow[] = [];
  const unrecognized: UnrecognizedLine[] = intro
    .filter((_, index) => !usedIndexes.has(index))
    .map((line, index) => ({ id: `intro-${index}`, text: line }));
  const lastClient = lines.reduce((last, line, index) => line.startsWith("@") ? index : last, firstClient);

  for (let index = firstClient; index < lines.length; index += 1) {
    const line = lines[index];
    if (!line.startsWith("@")) {
      const endsInQuantity = QUANTITY_PATTERN.test(line);
      if (parsePrice(line) !== null || (index < lastClient && hasLetters(line) && !endsInQuantity)) {
        return { ok: false, error: `Parece que “${line}” es otro producto. Pega una lista a la vez para no mezclar las cantidades.` };
      }
      unrecognized.push({ id: `line-${index}`, text: line });
      continue;
    }
    const content = line.replace(/^@[\s~]*/, "");
    const match = content.match(QUANTITY_PATTERN);
    const onlyQuantity = !match && /^\d{1,5}$/.test(content);
    rows.push({
      id: `row-${index}`,
      name: onlyQuantity ? "" : (match ? match[1] : content).replace(/[\s\-–:=]+$/, ""),
      quantity: match ? Number(match[2]) : onlyQuantity ? Number(content) : null,
      clientId: null,
    });
  }

  return { ok: true, list: { productName, price: parsePrice(header), rows, unrecognized } };
}

function areSimilarWords(first: string, second: string) {
  if (first === second) return true;
  if (Math.min(first.length, second.length) < 3 || Math.abs(first.length - second.length) > 1) return false;
  let start = 0;
  while (start < first.length && first[start] === second[start]) start += 1;
  // One letter changed, missing or added.
  return first.slice(start + 1) === second.slice(start + 1) ||
    first.slice(start) === second.slice(start + 1) ||
    first.slice(start + 1) === second.slice(start);
}

/** Suggestions for a possible typo. They are only shown; nothing is linked automatically. */
export function findSimilarNames<T extends NamedRecord>(
  name: string,
  records: T[],
  { sameFirstWord = false, limit = 5 } = {},
): T[] {
  const words = normalizeName(name).split(" ");
  return records
    .map((record) => {
      const recordWords = normalizeName(record.name).split(" ");
      if (sameFirstWord && !areSimilarWords(words[0], recordWords[0])) return { record, score: 0 };
      const available = [...recordWords];
      let common = 0;
      for (const word of words) {
        const index = available.findIndex((candidate) => areSimilarWords(word, candidate));
        if (index < 0) continue;
        available.splice(index, 1);
        common += 1;
      }
      return { record, score: (2 * common) / (words.length + recordWords.length) };
    })
    .filter(({ score }) => score >= 0.6)
    .sort((first, second) => second.score - first.score)
    .slice(0, limit)
    .map(({ record }) => record);
}

/** Compares the list with the current clients and with the lines this product already has on the sell date. */
export function classifyRows(
  rows: ListRow[],
  clients: { id: string; name: string }[],
  productLines: SellDateProductLine[],
): Map<string, RowStatus> {
  const clientIds = new Set(clients.map((client) => client.id));
  const idsByName = new Map<string, string[]>();
  for (const client of clients) {
    const key = normalizeName(client.name);
    idsByName.set(key, [...(idsByName.get(key) ?? []), client.id]);
  }

  const candidatesByRow = new Map(rows.map((row) => [
    row.id,
    row.clientId && clientIds.has(row.clientId) ? [row.clientId] : idsByName.get(normalizeName(row.name)) ?? [],
  ]));
  const keyOf = (row: ListRow) => {
    const candidates = candidatesByRow.get(row.id) ?? [];
    return candidates.length === 1 ? `id:${candidates[0]}` : `name:${normalizeName(row.name)}`;
  };
  const rowsByKey = new Map<string, ListRow[]>();
  for (const row of rows) rowsByKey.set(keyOf(row), [...(rowsByKey.get(keyOf(row)) ?? []), row]);

  return new Map(rows.map((row): [string, RowStatus] => {
    const candidates = candidatesByRow.get(row.id) ?? [];
    const clientId = candidates.length === 1 ? candidates[0] : null;
    // A mention of an unsaved contact is only a phone number.
    if (!clientId && !hasLetters(row.name)) return [row.id, { kind: "no-name" }];
    if (clientId) {
      const lines = productLines.filter((line) => line.clientId === clientId);
      const active = lines.filter((line) => line.status !== "CANCELADO");
      if (active.length) {
        return [row.id, {
          kind: "registered",
          clientId,
          quantity: active.reduce((sum, line) => sum + (line.quantity ?? 0), 0),
          prices: [...new Set(active.flatMap((line) => line.unitPrice === null ? [] : [line.unitPrice]))],
        }];
      }
      if (lines.length) return [row.id, { kind: "cancelled", clientId }];
    }
    const sameClient = rowsByKey.get(keyOf(row)) ?? [];
    if (sameClient.length > 1) {
      return [row.id, { kind: "repeated", firstRowId: sameClient[0].id, isFirst: sameClient[0].id === row.id }];
    }
    if (candidates.length > 1) return [row.id, { kind: "ambiguous", candidateIds: candidates }];
    if (!row.quantity) return [row.id, { kind: "no-quantity", clientId }];
    return [row.id, { kind: "add", clientId }];
  }));
}
