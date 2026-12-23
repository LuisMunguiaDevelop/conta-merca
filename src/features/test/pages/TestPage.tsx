import { useRef, useState, type ChangeEvent, type FormEvent } from "react";
import type { CellValue } from "read-excel-file/browser";
import { AppShell } from "../../../shared/layout/AppShell";
import { createMissingClients } from "../../clients/api/clientsApi";
import {
  createOrders,
  type NewOrderProduct,
} from "../../orders/api/ordersApi";
import { createSellDate } from "../../sell-dates/api/sellDatesApi";

type SpreadsheetData = {
  headers: string[];
  orders: SpreadsheetOrder[];
};

type SpreadsheetOrder = {
  number: string;
  client: string;
  totalProducts: number;
  rows: string[][];
};

type TestPageProps = {
  embedded?: boolean;
  onComplete?: () => void;
};

function todayAsInputValue() {
  const today = new Date();
  const year = today.getFullYear();
  const month = String(today.getMonth() + 1).padStart(2, "0");
  const day = String(today.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function formatCell(value: CellValue | null) {
  if (value === null) return "";
  if (value instanceof Date) return value.toLocaleDateString();
  return String(value);
}

function isDateCell(value: CellValue | null) {
  if (value instanceof Date) return true;
  if (typeof value !== "string") return false;
  return /^(?:\d{1,2}[./-]\d{1,2}[./-]\d{2,4}|\d{4}[./-]\d{1,2}[./-]\d{1,2})(?:\s+.*)?$/.test(
    value.trim(),
  );
}

function getNumericCellValue(value: string | undefined) {
  if (!value?.trim()) return null;
  const numericValue = Number(value.trim().replace(/[$,]/g, ""));
  return Number.isFinite(numericValue) ? numericValue : null;
}

function getQuantityValue(value: string | undefined) {
  const quantity = getNumericCellValue(value);
  return quantity !== null && Number.isInteger(quantity) ? quantity : 1;
}

function getUnitPriceValue(value: string | undefined) {
  return getNumericCellValue(value) ?? 0.0;
}

function getProductColumnIndexes(headers: string[]) {
  return {
    name: headers.findIndex((header) => /^productos?$/i.test(header.trim())),
    quantity: headers.findIndex(
      (header) => header.trim().toLowerCase() === "cantidad",
    ),
    unitPrice: headers.findIndex(
      (header) => header.trim().toLowerCase() === "p/u",
    ),
  };
}

function getOrderProducts(
  order: SpreadsheetOrder,
  headers: string[],
): NewOrderProduct[] {
  const columns = getProductColumnIndexes(headers);
  if (columns.name < 0 || columns.quantity < 0 || columns.unitPrice < 0) {
    throw new Error(
      'The spreadsheet must contain "productos", "cantidad", and "P/U" columns.',
    );
  }

  const products: NewOrderProduct[] = [];
  order.rows.forEach((row, rowIndex) => {
    const productName = row[columns.name]?.trim() ?? "";
    const quantityText = row[columns.quantity]?.trim() ?? "";
    const unitPriceText = row[columns.unitPrice]?.trim() ?? "";
    if (!productName && !quantityText && !unitPriceText) return;

    if (!productName) {
      throw new Error(
        `Order ${order.number}, product row ${rowIndex + 1} is missing a product name.`,
      );
    }

    products.push({
      product_name: productName,
      quantity: getQuantityValue(quantityText),
      unity_price: getUnitPriceValue(unitPriceText),
    });
  });
  return products;
}

function getOrderTotal(
  order: SpreadsheetOrder,
  headers: string[],
  changeValue: number,
) {
  if (!Number.isFinite(changeValue)) return null;
  const columns = getProductColumnIndexes(headers);
  if (columns.name < 0 || columns.quantity < 0 || columns.unitPrice < 0) {
    return null;
  }

  let total = 0;
  for (const row of order.rows) {
    const productName = row[columns.name]?.trim() ?? "";
    const quantityText = row[columns.quantity]?.trim() ?? "";
    const unitPriceText = row[columns.unitPrice]?.trim() ?? "";
    if (!productName && !quantityText && !unitPriceText) continue;

    const quantity = getQuantityValue(quantityText);
    const unitPrice = getUnitPriceValue(unitPriceText);
    if (!productName) return null;
    total += quantity * unitPrice * changeValue;
  }
  return total;
}

function formatOrderTotal(
  order: SpreadsheetOrder,
  headers: string[],
  changeValue: number,
) {
  const total = getOrderTotal(order, headers, changeValue);
  if (total === null) return "—";
  return `$${total.toLocaleString("en-US", { maximumFractionDigits: 2 })}`;
}

async function parseSpreadsheet(file: File): Promise<SpreadsheetData> {
  const { readSheet } = await import("read-excel-file/browser");
  const content = await readSheet(file, 1);
  const nonEmptyRows = content.filter((row) =>
    row.some((cell) => cell !== null && formatCell(cell).trim() !== ""),
  );
  const headerRow = nonEmptyRows[0];

  if (!headerRow) {
    throw new Error("The first worksheet doesn't contain any data.");
  }

  const columnCount = Math.min(
    nonEmptyRows.reduce((max, row) => Math.max(max, row.length), 0),
    5,
  );
  const firstRowHeaders = Array.from({ length: columnCount }, (_, index) =>
    formatCell(headerRow[index] ?? null).trim() || `Column ${index + 1}`,
  );
  const firstRowProductColumns = getProductColumnIndexes(firstRowHeaders);
  const hasHeaders = firstRowProductColumns.name >= 0 &&
    firstRowProductColumns.quantity >= 0 &&
    firstRowProductColumns.unitPrice >= 0;
  const headers = hasHeaders
    ? firstRowHeaders
    : ["No. Pedido", "Cliente", "Productos", "Cantidad", "P/U"];
  const productColumns = getProductColumnIndexes(headers);
  const dataRows = hasHeaders ? nonEmptyRows.slice(1) : nonEmptyRows;
  const rows = dataRows.map((row) =>
    headers.map((_, index) => {
      const value = row[index] ?? null;
      if (index === 0 && isDateCell(value)) return "";
      return formatCell(value);
    }),
  ).filter((row) => row.some((cell) => cell.trim() !== ""));
  const orders: SpreadsheetOrder[] = [];
  let currentOrder: SpreadsheetOrder | null = null;

  for (const row of rows) {
    const orderNumber = row[0]?.trim() ?? "";
    const client = row[1]?.trim() ?? "";
    const product = row[productColumns.name]?.trim() ?? "";
    const rowQuantity = getNumericCellValue(row[productColumns.quantity]);
    const isTotalRow =
      rowQuantity !== null &&
      (!product || /^(?:total|subtotal|suma)\b/i.test(product));

    if (isTotalRow) {
      if (currentOrder) currentOrder.totalProducts = rowQuantity;
      continue;
    }

    if (orderNumber) {
      currentOrder = { number: orderNumber, client, totalProducts: 0, rows: [] };
      orders.push(currentOrder);
    }

    if (!currentOrder) continue;
    if (client) currentOrder.client = client;
    currentOrder.rows.push(row);
    currentOrder.totalProducts += product
      ? getQuantityValue(row[productColumns.quantity])
      : rowQuantity ?? 0;
  }

  return { headers, orders };
}

export function TestPage({
  embedded = false,
  onComplete,
}: TestPageProps = {}) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [spreadsheet, setSpreadsheet] = useState<SpreadsheetData | null>(null);
  const [fileName, setFileName] = useState("");
  const [selectedClient, setSelectedClient] = useState("");
  const [sellDate, setSellDate] = useState(todayAsInputValue);
  const [changeValue, setChangeValue] = useState("");
  const [savingSellDate, setSavingSellDate] = useState(false);
  const [pendingSellDateId, setPendingSellDateId] = useState<string | null>(null);
  const [sellDateError, setSellDateError] = useState<string | null>(null);
  const [sellDateSuccess, setSellDateSuccess] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const clients = Array.from(
    new Set(
      spreadsheet?.orders
        .map((order) => order.client)
        .filter((client) => client.length > 0) ?? [],
    ),
  ).sort((a, b) => a.localeCompare(b));
  const visibleOrders =
    spreadsheet?.orders.filter(
      (order) => !selectedClient || order.client === selectedClient,
    ) ?? [];

  async function handleFileChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;

    if (!file.name.toLowerCase().endsWith(".xlsx")) {
      setError("Choose an .xlsx file.");
      return;
    }

    setLoading(true);
    setError(null);
    try {
      const data = await parseSpreadsheet(file);
      setSpreadsheet(data);
      setFileName(file.name);
      setSelectedClient("");
      setSellDateError(null);
      setSellDateSuccess(null);
    } catch (uploadError) {
      setError(
        uploadError instanceof Error
          ? `Couldn't read this spreadsheet: ${uploadError.message}`
          : "Couldn't read this spreadsheet.",
      );
    } finally {
      setLoading(false);
    }
  }

  async function handleCreateSellDate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const numericChangeValue = Number(changeValue);
    if (!Number.isFinite(numericChangeValue)) {
      setSellDateError("Enter a valid numeric change value.");
      return;
    }

    setSavingSellDate(true);
    setSellDateError(null);
    setSellDateSuccess(null);
    let clientsSaved = false;
    let sellDateSaved = false;
    try {
      if (embedded && spreadsheet) {
        const ordersToRegister = spreadsheet.orders.map((order) => {
          const internalNumber = Number(order.number.trim());
          if (
            !Number.isInteger(internalNumber) ||
            internalNumber < -2147483648 ||
            internalNumber > 2147483647
          ) {
            throw new Error(
              `Order number "${order.number}" must be a valid 32-bit integer.`,
            );
          }
          if (!order.client.trim()) {
            throw new Error(
              `Order ${order.number} doesn't have a client name.`,
            );
          }
          return {
            ...order,
            internalNumber,
            products: getOrderProducts(order, spreadsheet.headers),
          };
        });
        const clientIdsByName = await createMissingClients(
          spreadsheet.orders.map((order) => order.client),
        );
        clientsSaved = true;

        const orderRecords = ordersToRegister.map((order) => {
          const clientId = clientIdsByName.get(
            order.client.trim().toLocaleLowerCase(),
          );
          if (!clientId) {
            throw new Error(
              `Couldn't find a Neon client for order ${order.number}.`,
            );
          }
          return {
            client_id: clientId,
            internal_number: order.internalNumber,
            products: order.products,
          };
        });

        const sellDateId =
          pendingSellDateId ??
          (await createSellDate(sellDate, numericChangeValue)).id;
        if (pendingSellDateId === null) {
          setPendingSellDateId(sellDateId);
        }
        sellDateSaved = true;
        await createOrders(
          orderRecords.map((order) => ({
            ...order,
            sell_date_id: sellDateId,
          })),
        );
        setPendingSellDateId(null);
      } else {
        await createSellDate(sellDate, numericChangeValue);
      }
      setChangeValue("");
      setSellDateSuccess(
        embedded
          ? "Clients and orders processed, and sell date registered successfully."
          : "Sell date registered successfully.",
      );
      if (embedded) onComplete?.();
    } catch (submitError) {
      const errorMessage =
        submitError instanceof Error ? ` ${submitError.message}` : "";
      setSellDateError(
        !embedded
          ? `Couldn't register the sell date.${errorMessage}`
          : !clientsSaved
            ? `Couldn't prepare or save the spreadsheet clients and orders.${errorMessage}`
            : !sellDateSaved
              ? `Clients were saved, but the sell date couldn't be registered.${errorMessage}`
              : `The sell date was registered, but the spreadsheet orders couldn't be registered.${errorMessage}`,
      );
    } finally {
      setSavingSellDate(false);
    }
  }

  const content = (
    <div className="content-card">
        <div className="content-card-header">
          <div>
            <p className="eyebrow">Spreadsheet import</p>
            <h2>Upload an Excel file</h2>
          </div>
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            disabled={loading || savingSellDate || pendingSellDateId !== null}
          >
            {loading ? "Reading…" : "Choose .xlsx file"}
          </button>
          <input
            ref={fileInputRef}
            className="spreadsheet-file-input"
            type="file"
            accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
            onChange={(event) => void handleFileChange(event)}
            tabIndex={-1}
            aria-hidden="true"
          />
        </div>

        {error && <p className="table-message error" role="alert">{error}</p>}

        {spreadsheet ? (
          <>
            <div className="spreadsheet-toolbar">
              <p className="spreadsheet-summary" role="status">
                Showing {visibleOrders.length} of {spreadsheet.orders.length}{" "}
                {spreadsheet.orders.length === 1 ? "order" : "orders"} from {fileName}
              </p>
              <label className="spreadsheet-filter">
                Filter by client
                <select
                  value={selectedClient}
                  onChange={(event) => setSelectedClient(event.target.value)}
                >
                  <option value="">All clients</option>
                  {clients.map((client) => (
                    <option key={client} value={client}>{client}</option>
                  ))}
                </select>
              </label>
            </div>
            <section className="sell-date-entry" aria-labelledby="sell-date-entry-title">
              <h3 id="sell-date-entry-title">Register a sell date</h3>
              <form className="sell-date-entry-form" onSubmit={handleCreateSellDate}>
                <label>
                  Date
                  <input
                    type="date"
                    value={sellDate}
                    onChange={(event) => {
                      setSellDate(event.target.value);
                      setSellDateError(null);
                      setSellDateSuccess(null);
                    }}
                    required
                    disabled={savingSellDate || pendingSellDateId !== null}
                  />
                </label>
                <label>
                  Change value (MXN per USD)
                  <input
                    type="number"
                    value={changeValue}
                    onChange={(event) => {
                      setChangeValue(event.target.value);
                      setSellDateError(null);
                      setSellDateSuccess(null);
                    }}
                    min="0.0001"
                    step="0.0001"
                    placeholder="18.00"
                    required
                    disabled={savingSellDate || pendingSellDateId !== null}
                  />
                </label>
                <button
                  type="submit"
                  disabled={savingSellDate || !sellDate || !changeValue}
                >
                  {savingSellDate
                    ? "Registering…"
                    : pendingSellDateId
                      ? "Retry order registration"
                      : "Register sell date"}
                </button>
              </form>
              {sellDateError && (
                <p className="error sell-date-entry-message" role="alert">
                  {sellDateError}
                </p>
              )}
              {sellDateSuccess && (
                <p className="banner sell-date-entry-message" role="status">
                  {sellDateSuccess}
                </p>
              )}
            </section>
            {visibleOrders.length > 0 ? (
              <div className="spreadsheet-orders">
                {visibleOrders.map((order, orderIndex) => (
                  <article
                    className="spreadsheet-order"
                    key={`${order.number}-${orderIndex}`}
                  >
                    <header className="spreadsheet-order-header">
                      <div>
                        <span>No. pedido</span>
                        <strong>{order.number}</strong>
                      </div>
                      <div>
                        <span>Cliente</span>
                        <strong>{order.client || "Client not specified"}</strong>
                      </div>
                      <div>
                        <span>Total de productos</span>
                        <strong>{order.totalProducts}</strong>
                      </div>
                      <div>
                        <span>Total (MXN)</span>
                        <strong>
                          {formatOrderTotal(
                            order,
                            spreadsheet.headers,
                            changeValue.trim()
                              ? Number(changeValue)
                              : Number.NaN,
                          )}
                        </strong>
                      </div>
                    </header>
                    <details className="spreadsheet-order-products">
                      <summary>Product list ({order.rows.length})</summary>
                      <div className="spreadsheet-wrap">
                        <table
                          className="spreadsheet-table"
                          aria-label={`Order ${order.number} details`}
                        >
                          <thead>
                            <tr>
                              {spreadsheet.headers.slice(2).map((header, index) => (
                                <th scope="col" key={`${header}-${index + 2}`}>{header}</th>
                              ))}
                            </tr>
                          </thead>
                          <tbody>
                            {order.rows.map((row, rowIndex) => (
                              <tr key={rowIndex}>
                                {row.slice(2).map((cell, columnIndex) => (
                                  <td key={columnIndex + 2}>{cell}</td>
                                ))}
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </details>
                  </article>
                ))}
              </div>
            ) : (
              <div className="empty-table">
                <p>No orders found</p>
                <span>Try selecting a different client.</span>
              </div>
            )}
          </>
        ) : (
          !error && (
            <div className="empty-table">
              <p>No spreadsheet uploaded</p>
              <span>Choose an .xlsx file to view its first worksheet here.</span>
            </div>
          )
        )}
    </div>
  );

  return embedded ? content : <AppShell title="test">{content}</AppShell>;
}
