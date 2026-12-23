import type { SalesOrderProduct } from "../api/ordersApi";

export type ExcelOrder = {
  internalNumber: number | null;
  clientName: string | null;
  products: SalesOrderProduct[];
};

type ExcelRow = {
  cells: string[];
  kind: "product" | "total" | "spacer";
  boldColumns?: number[];
};

function formatSellDate(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) throw new Error("La fecha de venta no es válida.");
  const day = new Intl.DateTimeFormat("es-MX", { day: "2-digit", timeZone: "UTC" }).format(date);
  const month = new Intl.DateTimeFormat("es-MX", { month: "short", timeZone: "UTC" })
    .format(date).replace(/\.$/, "").toLocaleLowerCase("es-MX");
  const year = new Intl.DateTimeFormat("es-MX", { year: "numeric", timeZone: "UTC" }).format(date);
  return `${day}/${month}/${year}`;
}

export async function copyOrdersAsExcel(orders: ExcelOrder[], sellDate: string) {
  if (!orders.length) throw new Error("No hay pedidos para copiar.");
  const sellDateLabel = formatSellDate(sellDate);
  const rows: ExcelRow[] = [];
  for (const [orderIndex, order] of orders.entries()) {
    const clientName = order.clientName ?? "";
    const productRows = order.products.length ? order.products : [null];
    for (const [productIndex, product] of productRows.entries()) {
      rows.push({
        kind: "product",
        boldColumns: productIndex === 0 ? [0, 1] : undefined,
        cells: [
          productIndex === 0 ? String(order.internalNumber ?? "") : "",
          productIndex === 0 ? clientName : "",
          product?.productName ?? "",
          product?.quantity == null ? "" : String(product.quantity),
          product?.unitPrice == null ? "" : `$${product.unitPrice}`,
          product?.status ?? "",
        ],
      });
    }
    const totalQuantity = order.products.reduce(
      (total, product) => total + (product.quantity ?? 0),
      0,
    );
    rows.push({
      kind: "total",
      cells: [sellDateLabel, `Total ${clientName}`.trim(), "", String(totalQuantity), "", ""],
    });
    if (orderIndex < orders.length - 1) {
      rows.push({ kind: "spacer", cells: ["", "", "", "", "", ""] });
    }
  }

  const sanitizeCell = (cell: string) => cell.replace(/[\t\r\n]/g, " ");
  const escapeHtml = (cell: string) => sanitizeCell(cell)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/\"/g, "&quot;");
  const text = rows
    .map(({ cells }) => cells.map(sanitizeCell).join("\t"))
    .join("\r\n");
  const html = `<table style="border-collapse:collapse;font-family:Calibri,sans-serif;font-size:14pt"><tbody>${rows.map(({ cells, kind, boldColumns }) => {
    const rowStyle = kind === "total"
      ? "font-weight:bold;border-top:1px solid #2563eb;border-bottom:1px solid #2563eb;"
      : "";
    return `<tr style="${rowStyle}">${cells.map((cell, index) => {
      const cellStyle = boldColumns?.includes(index) ? "font-weight:bold;" : "";
      return `<td style="padding:2px 6px;font-family:Calibri,sans-serif;font-size:14pt;${rowStyle}${cellStyle}">${escapeHtml(cell)}</td>`;
    }).join("")}</tr>`;
  }).join("")}</tbody></table>`;

  if (navigator.clipboard?.write && typeof ClipboardItem !== "undefined") {
    await navigator.clipboard.write([new ClipboardItem({
      "text/html": new Blob([html], { type: "text/html" }),
      "text/plain": new Blob([text], { type: "text/plain" }),
    })]);
  } else if (navigator.clipboard?.writeText) {
    await navigator.clipboard.writeText(text);
  } else {
    throw new Error("El portapapeles no está disponible.");
  }
}
