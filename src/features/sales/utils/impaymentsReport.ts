export type ImpaymentReportStatus = "unpaid" | "partial" | "favor";

export type ImpaymentReportRow = {
  internalNumber: number | null;
  clientName: string;
  comment: string | null;
  balance: number;
  status: ImpaymentReportStatus;
};

export type ImpaymentReportData = {
  sellDate: string;
  orders: ImpaymentReportRow[];
};

const IMAGE_WIDTH = 1080;
const OUTER_PADDING = 48;
const CARD_PADDING = 56;
const TABLE_HEADER_HEIGHT = 64;

function formatSpanishDate(value: string) {
  const dateOnly = value.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  const date = dateOnly
    ? new Date(Date.UTC(Number(dateOnly[1]), Number(dateOnly[2]) - 1, Number(dateOnly[3])))
    : new Date(value);
  if (Number.isNaN(date.getTime())) throw new Error("La fecha de venta no es válida.");
  const day = new Intl.DateTimeFormat("es-MX", { day: "numeric", timeZone: "UTC" }).format(date);
  const month = new Intl.DateTimeFormat("es-MX", { month: "long", timeZone: "UTC" }).format(date);
  const year = new Intl.DateTimeFormat("es-MX", { year: "numeric", timeZone: "UTC" }).format(date);
  return `${day} ${month[0].toLocaleUpperCase("es-MX")}${month.slice(1)} de ${year}`;
}

function formatMoney(value: number) {
  const absoluteAmount = Math.abs(value).toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return value < 0 ? `-$${absoluteAmount} MXN` : `$${absoluteAmount} MXN`;
}

function wrapText(context: CanvasRenderingContext2D, text: string, maxWidth: number) {
  const words = text.split(/\s+/);
  const lines: string[] = [];
  let line = "";
  for (const word of words) {
    const candidate = line ? `${line} ${word}` : word;
    if (line && context.measureText(candidate).width > maxWidth) {
      lines.push(line);
      line = word;
    } else {
      line = candidate;
    }
  }
  if (line) lines.push(line);
  return lines;
}

function roundRect(context: CanvasRenderingContext2D, x: number, y: number, width: number, height: number, radius: number) {
  context.beginPath();
  context.moveTo(x + radius, y);
  context.lineTo(x + width - radius, y);
  context.quadraticCurveTo(x + width, y, x + width, y + radius);
  context.lineTo(x + width, y + height - radius);
  context.quadraticCurveTo(x + width, y + height, x + width - radius, y + height);
  context.lineTo(x + radius, y + height);
  context.quadraticCurveTo(x, y + height, x, y + height - radius);
  context.lineTo(x, y + radius);
  context.quadraticCurveTo(x, y, x + radius, y);
  context.closePath();
}

function makePdf(jpeg: Uint8Array, pixelWidth: number, pixelHeight: number) {
  const encoder = new TextEncoder();
  const pageWidth = 595;
  const pageHeight = pageWidth * pixelHeight / pixelWidth;
  const stream = encoder.encode(`q ${pageWidth} 0 0 ${pageHeight} 0 0 cm /Im0 Do Q`);
  const objects: Uint8Array[] = [
    encoder.encode("1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n"),
    encoder.encode("2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n"),
    encoder.encode(`3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pageWidth} ${pageHeight}] /Resources << /XObject << /Im0 4 0 R >> >> /Contents 5 0 R >>\nendobj\n`),
    new Uint8Array([
      ...encoder.encode(`4 0 obj\n<< /Type /XObject /Subtype /Image /Width ${pixelWidth} /Height ${pixelHeight} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpeg.length} >>\nstream\n`),
      ...jpeg,
      ...encoder.encode("\nendstream\nendobj\n"),
    ]),
    encoder.encode(`5 0 obj\n<< /Length ${stream.length} >>\nstream\n${new TextDecoder().decode(stream)}\nendstream\nendobj\n`),
  ];

  const header = encoder.encode("%PDF-1.4\n");
  const offsets: number[] = [];
  let length = header.length;
  for (const object of objects) {
    offsets.push(length);
    length += object.length;
  }
  const xrefOffset = length;
  const xref = encoder.encode(
    `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.map((offset) => `${String(offset).padStart(10, "0")} 00000 n \n`).join("")}trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF`,
  );
  const pdf = new Uint8Array(header.length + length - header.length + xref.length);
  let cursor = 0;
  for (const chunk of [header, ...objects, xref]) {
    pdf.set(chunk, cursor);
    cursor += chunk.length;
  }
  return pdf;
}

export async function createImpaymentsReport(data: ImpaymentReportData) {
  const canvas = document.createElement("canvas");
  const context = canvas.getContext("2d");
  if (!context) throw new Error("No se pudo preparar el reporte.");

  const contentWidth = IMAGE_WIDTH - OUTER_PADDING * 2 - CARD_PADDING * 2;
  const numberWidth = 100;
  const clientWidth = 190;
  const balanceWidth = 210;
  const commentWidth = contentWidth - numberWidth - clientWidth - balanceWidth;
  context.font = "500 19px Segoe UI, Arial, sans-serif";
  const statusOrder: Record<ImpaymentReportStatus, number> = {
    unpaid: 0,
    partial: 1,
    favor: 2,
  };
  const rows = data.orders.map((order) => {
    const comment = order.comment?.trim() || "Sin comentario";
    const clientLines = wrapText(context, order.clientName.trim() || "Cliente desconocido", clientWidth - 24);
    const commentLines = wrapText(context, comment, commentWidth - 24);
    return { ...order, clientLines, commentLines, height: Math.max(76, Math.max(clientLines.length, commentLines.length) * 26 + 34) };
  }).sort((first, second) =>
    statusOrder[first.status] - statusOrder[second.status] ||
    (first.internalNumber ?? Number.MAX_SAFE_INTEGER) - (second.internalNumber ?? Number.MAX_SAFE_INTEGER),
  );
  const rowsHeight = rows.length
    ? rows.reduce((height, row) => height + row.height, 0) + (rows.length - 1) * 10
    : 76;
  const tableTop = 48 + 64 + 48 + 42 + 38;
  const cardHeight = tableTop + TABLE_HEADER_HEIGHT + rowsHeight + 88;
  canvas.width = IMAGE_WIDTH;
  canvas.height = cardHeight + OUTER_PADDING * 2;

  context.fillStyle = "#f3f5f2";
  context.fillRect(0, 0, canvas.width, canvas.height);
  const cardX = OUTER_PADDING;
  const cardY = OUTER_PADDING;
  const cardWidth = IMAGE_WIDTH - OUTER_PADDING * 2;
  roundRect(context, cardX, cardY, cardWidth, cardHeight, 28);
  context.fillStyle = "#ffffff";
  context.fill();

  const contentX = cardX + CARD_PADDING;
  const contentRight = cardX + cardWidth - CARD_PADDING;
  context.fillStyle = "#147d72";
  roundRect(context, contentX, cardY + 48, 12, 30, 6);
  context.fill();
  context.font = "700 24px Segoe UI, Arial, sans-serif";
  context.fillStyle = "#147d72";
  context.fillText("REPORTE DE IMPAGOS", contentX + 26, cardY + 70);
  context.font = "600 21px Segoe UI, Arial, sans-serif";
  context.fillStyle = "#243735";
  context.fillText(formatSpanishDate(data.sellDate), contentX, cardY + 118);

  const legendItems = [
    { label: "No pagado", background: "#fef2f2", border: "#fecaca", color: "#b91c1c" },
    { label: "Saldo pendiente", background: "#fffbeb", border: "#fde68a", color: "#a16207" },
    { label: "Saldo a favor", background: "#ecfeff", border: "#a5f3fc", color: "#0e7490" },
  ];
  let legendX = contentX;
  context.font = "700 13px Segoe UI, Arial, sans-serif";
  for (const item of legendItems) {
    const itemWidth = context.measureText(item.label).width + 44;
    roundRect(context, legendX, cardY + 140, itemWidth, 32, 16);
    context.fillStyle = item.background;
    context.fill();
    context.strokeStyle = item.border;
    context.lineWidth = 1;
    context.stroke();
    context.fillStyle = item.color;
    context.beginPath();
    context.arc(legendX + 14, cardY + 156, 4, 0, Math.PI * 2);
    context.fill();
    context.fillText(item.label, legendX + 24, cardY + 160);
    legendX += itemWidth + 10;
  }

  let y = cardY + tableTop;
  context.fillStyle = "#f1f6f4";
  roundRect(context, contentX, y, contentWidth, TABLE_HEADER_HEIGHT, 12);
  context.fill();
  context.font = "700 14px Segoe UI, Arial, sans-serif";
  context.fillStyle = "#61736f";
  context.textBaseline = "middle";
  context.fillText("NO. PEDIDO", contentX + 16, y + TABLE_HEADER_HEIGHT / 2);
  context.fillText("CLIENTE", contentX + numberWidth + 12, y + TABLE_HEADER_HEIGHT / 2);
  context.fillText("COMENTARIO", contentX + numberWidth + clientWidth + 12, y + TABLE_HEADER_HEIGHT / 2);
  context.textAlign = "right";
  context.fillText("SALDO ACTUAL", contentRight - 16, y + TABLE_HEADER_HEIGHT / 2);
  context.textAlign = "left";
  context.textBaseline = "alphabetic";
  y += TABLE_HEADER_HEIGHT + 10;

  if (!rows.length) {
    roundRect(context, contentX, y, contentWidth, rowsHeight, 12);
    context.fillStyle = "#f3f4f6";
    context.fill();
    context.font = "500 18px Segoe UI, Arial, sans-serif";
    context.fillStyle = "#667775";
    context.fillText("No hay saldos pendientes para esta fecha de venta.", contentX + 18, y + 44);
  } else {
    for (const row of rows) {
      const palette = row.status === "unpaid"
        ? { background: "#fef2f2", border: "#fecaca", text: "#b91c1c" }
        : row.status === "partial"
          ? { background: "#fffbeb", border: "#fde68a", text: "#a16207" }
          : { background: "#ecfeff", border: "#a5f3fc", text: "#0e7490" };
      roundRect(context, contentX, y, contentWidth, row.height, 12);
      context.fillStyle = palette.background;
      context.fill();
      context.strokeStyle = palette.border;
      context.lineWidth = 1;
      context.stroke();

      context.textBaseline = "middle";
      context.font = "700 18px Segoe UI, Arial, sans-serif";
      context.fillStyle = "#374151";
      context.textAlign = "center";
      context.fillText(String(row.internalNumber ?? "—"), contentX + numberWidth / 2, y + row.height / 2);
      context.textAlign = "left";
      context.textBaseline = "top";
      context.font = "600 17px Segoe UI, Arial, sans-serif";
      context.fillStyle = row.status === "favor" ? palette.text : "#243735";
      row.clientLines.forEach((line, index) => {
        context.fillText(line, contentX + numberWidth + 12, y + 18 + index * 26);
      });
      context.fillStyle = palette.text;
      row.commentLines.forEach((line, index) => {
        context.fillText(line, contentX + numberWidth + clientWidth + 12, y + 18 + index * 26);
      });
      context.textBaseline = "middle";
      context.textAlign = "right";
      context.font = "700 19px Segoe UI, Arial, sans-serif";
      context.fillStyle = palette.text;
      context.fillText(`${row.status === "favor" ? "+" : ""}${formatMoney(row.balance)}`, contentRight - 16, y + row.height / 2);
      context.textAlign = "left";
      context.textBaseline = "alphabetic";
      y += row.height + 10;
    }
  }

  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((image) => image ? resolve(image) : reject(new Error("No se pudo crear la imagen del reporte.")), "image/png");
  });
  const jpegBase64 = canvas.toDataURL("image/jpeg", 0.92).split(",")[1];
  const jpegBinary = atob(jpegBase64);
  const jpeg = Uint8Array.from(jpegBinary, (character) => character.charCodeAt(0));
  return { blob, pdfBytes: makePdf(jpeg, canvas.width, canvas.height) };
}
