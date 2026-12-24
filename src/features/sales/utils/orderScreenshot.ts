export type OrderScreenshotProduct = {
  productName: string | null;
  quantity: number | null;
  unitPrice: number | null;
  status: "NORMAL" | "CANCELADO" | "ACTUALIZADO";
};

export type OrderScreenshotPayment = {
  amount: number;
  date: string;
  type: string;
  description: string | null;
};

export type OrderScreenshotData = {
  clientName: string;
  internalNumber: number | null;
  sellDate: string;
  changeValue: number | null;
  total: number;
  payedCheck: boolean;
  payments: OrderScreenshotPayment[];
  favorBalance: number;
  products: OrderScreenshotProduct[];
};

const IMAGE_WIDTH = 1080;
const OUTER_PADDING = 48;
const CARD_PADDING = 64;
const TOTAL_BOX_HEIGHT = 180;
const PAYMENT_SUMMARY_HEIGHT = 148;
const PRODUCT_TABLE_HEADER_HEIGHT = 70;

function formatSpanishPaymentDate(value: string) {
  const dateOnly = value.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  const date = dateOnly
    ? new Date(Date.UTC(Number(dateOnly[1]), Number(dateOnly[2]) - 1, Number(dateOnly[3])))
    : new Date(value);
  if (Number.isNaN(date.getTime())) throw new Error("A payment has an invalid date.");
  return new Intl.DateTimeFormat("es-MX", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  }).format(date);
}

function formatSpanishSellDate(value: string) {
  const dateOnly = value.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  const date = dateOnly
    ? new Date(
        Date.UTC(
          Number(dateOnly[1]),
          Number(dateOnly[2]) - 1,
          Number(dateOnly[3]),
        ),
      )
    : new Date(value);

  if (Number.isNaN(date.getTime())) {
    throw new Error("The sell date isn't valid.");
  }

  const day = new Intl.DateTimeFormat("es-MX", {
    day: "numeric",
    timeZone: "UTC",
  }).format(date);
  const month = new Intl.DateTimeFormat("es-MX", {
    month: "long",
    timeZone: "UTC",
  }).format(date);
  const year = new Intl.DateTimeFormat("es-MX", {
    year: "numeric",
    timeZone: "UTC",
  }).format(date);

  return `${day} ${month[0].toLocaleUpperCase("es-MX")}${month.slice(1)} de ${year}`;
}

function formatMoney(value: number, currency: string) {
  return `$${value.toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })} ${currency}`;
}

function wrapText(
  context: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
) {
  const words = text.split(/\s+/);
  const lines: string[] = [];
  let line = "";

  for (const word of words) {
    if (context.measureText(word).width > maxWidth) {
      if (line) {
        lines.push(line);
        line = "";
      }
      let segment = "";
      for (const character of word) {
        const candidate = segment + character;
        if (segment && context.measureText(candidate).width > maxWidth) {
          lines.push(segment);
          segment = character;
        } else {
          segment = candidate;
        }
      }
      line = segment;
      continue;
    }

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

function drawPaidAmountLine(
  context: CanvasRenderingContext2D,
  x: number,
  y: number,
  maxWidth: number,
  amount: string,
  chip: string,
  chipFill: string,
  chipColor: string,
  chipStroke?: string,
) {
  context.textAlign = "left";
  context.textBaseline = "middle";
  context.font = "800 13px Segoe UI, Arial, sans-serif";
  const chipWidth = context.measureText(chip).width + 20;
  const gap = 10;
  let fontSize = 22;
  context.font = `700 ${fontSize}px Segoe UI, Arial, sans-serif`;
  while (fontSize > 14 && context.measureText(amount).width + gap + chipWidth > maxWidth) {
    fontSize -= 1;
    context.font = `700 ${fontSize}px Segoe UI, Arial, sans-serif`;
  }
  context.fillStyle = "#166534";
  context.fillText(amount, x, y);
  const chipX = x + context.measureText(amount).width + gap;
  const chipY = y;
  const chipHeight = 24;
  roundRect(context, chipX, chipY - chipHeight / 2, chipWidth, chipHeight, chipHeight / 2);
  context.fillStyle = chipFill;
  context.fill();
  if (chipStroke) {
    context.strokeStyle = chipStroke;
    context.lineWidth = 1;
    context.stroke();
  }
  context.font = "800 13px Segoe UI, Arial, sans-serif";
  context.fillStyle = chipColor;
  context.fillText(chip, chipX + 10, chipY + 1);
  context.textBaseline = "alphabetic";
}

function roundRect(
  context: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  radius: number,
) {
  context.beginPath();
  context.moveTo(x + radius, y);
  context.lineTo(x + width - radius, y);
  context.quadraticCurveTo(x + width, y, x + width, y + radius);
  context.lineTo(x + width, y + height - radius);
  context.quadraticCurveTo(
    x + width,
    y + height,
    x + width - radius,
    y + height,
  );
  context.lineTo(x + radius, y + height);
  context.quadraticCurveTo(x, y + height, x, y + height - radius);
  context.lineTo(x, y + radius);
  context.quadraticCurveTo(x, y, x + radius, y);
  context.closePath();
}

export async function createOrderScreenshot(data: OrderScreenshotData) {
  const changeValue = data.changeValue;
  if (!data.clientName.trim()) {
    throw new Error("The order needs a client name before creating its image.");
  }
  if (!Number.isFinite(data.total)) {
    throw new Error("The order total isn't available yet.");
  }
  if (changeValue === null || !Number.isFinite(changeValue)) {
    throw new Error("The exchange rate for this sell date isn't available.");
  }
  if (!Number.isFinite(data.favorBalance) || data.favorBalance < 0) {
    throw new Error("The client's favor balance isn't available.");
  }
  if (data.products.length === 0) {
    throw new Error("Add at least one product before creating the order image.");
  }

  const canvas = document.createElement("canvas");
  const context = canvas.getContext("2d");
  if (!context) {
    throw new Error("Couldn't prepare the order image in this browser.");
  }

  const contentWidth = IMAGE_WIDTH - OUTER_PADDING * 2 - CARD_PADDING * 2;
  const productColumnWidth = contentWidth * 0.34;
  const quantityColumnWidth = contentWidth * 0.11;
  const unitPriceColumnWidth = contentWidth * 0.18;
  const totalDollarsColumnWidth = contentWidth * 0.18;
  const productNameWidth = productColumnWidth - 36;
  context.font = "500 24px Segoe UI, Arial, sans-serif";
  const productRows = data.products.map((product) => {
    if (
      !product.productName?.trim() ||
      product.quantity === null ||
      !Number.isFinite(product.quantity) ||
      product.unitPrice === null ||
      !Number.isFinite(product.unitPrice)
    ) {
      throw new Error("Every product needs a name, quantity, and unit price.");
    }
    const productName = product.productName.trim();
    const totalDollars = product.quantity * product.unitPrice;
    const totalMxn = totalDollars * changeValue;
    if (!Number.isFinite(totalDollars) || !Number.isFinite(totalMxn)) {
      throw new Error("Couldn't calculate a product total for the order image.");
    }
    const nameLines = wrapText(context, productName, productNameWidth);
    return {
      quantity: product.quantity,
      unitPrice: product.unitPrice,
      totalDollars,
      totalMxn,
      nameLines,
      status: product.status ?? "NORMAL",
      height: Math.max(82, nameLines.length * 32 + 32),
    };
  });
  const totalDollars = productRows.reduce(
    (total, product) => total + product.quantity * product.unitPrice,
    0,
  );
  if (!Number.isFinite(totalDollars)) {
    throw new Error("Couldn't calculate the order total in dollars.");
  }

  const paymentRows = data.payments.map((payment) => {
    if (!Number.isFinite(payment.amount) || payment.amount <= 0 || !payment.type.trim()) {
      throw new Error("A payment has an invalid amount or type.");
    }
    const normalizedType = payment.type.trim().toLocaleLowerCase("es-MX");
    const favorApplied = normalizedType === "saldo a favor aplicado";
    const type = favorApplied ? "Saldo a favor aplicado" : payment.type.trim();
    const description = payment.description?.trim() ?? "";
    const date = formatSpanishPaymentDate(payment.date);
    const detailWidth = contentWidth - 270;
    context.font = "700 18px Segoe UI, Arial, sans-serif";
    const typeLines = wrapText(context, type, detailWidth);
    context.font = "400 15px Segoe UI, Arial, sans-serif";
    const descriptionLines = description
      ? wrapText(context, description, detailWidth)
      : [];
    const height = Math.max(82, 48 + typeLines.length * 23 + descriptionLines.length * 19);
    return { amount: payment.amount, date, typeLines, descriptionLines, favorApplied, height };
  });
  const totalPaid = paymentRows.reduce((sum, payment) => sum + payment.amount, 0);
  const moneyPaid = paymentRows
    .filter((payment) => !payment.favorApplied)
    .reduce((sum, payment) => sum + payment.amount, 0);
  const favorPaid = paymentRows
    .filter((payment) => payment.favorApplied)
    .reduce((sum, payment) => sum + payment.amount, 0);
  if (!Number.isFinite(totalPaid) || !Number.isFinite(moneyPaid) || !Number.isFinite(favorPaid)) {
    throw new Error("Couldn't calculate the paid total for the order image.");
  }
  const rawPendingBalance = Math.round(
    (data.total - totalPaid + Number.EPSILON) * 100,
  ) / 100;
  const generatedFavorBalance = rawPendingBalance < 0;
  const pendingBalance = Math.max(0, rawPendingBalance);
  const generatedFavor = Math.round(
    Math.max(0, totalPaid - data.total) * 100,
  ) / 100;
  let favorNoticeLines: string[] = [];
  if (generatedFavor > 0) {
    context.font = "600 17px Segoe UI, Arial, sans-serif";
    favorNoticeLines = wrapText(
      context,
      `Este pedido generó ${formatMoney(generatedFavor, "MXN")} de saldo a favor. Saldo a favor actual del cliente: ${formatMoney(data.favorBalance, "MXN")}.`,
      contentWidth - 40,
    );
  }
  const paymentRowsHeight = paymentRows.length
    ? paymentRows.reduce((sum, payment) => sum + payment.height, 0) + (paymentRows.length - 1) * 10
    : 68;
  const favorNoticeHeight = favorNoticeLines.length ? favorNoticeLines.length * 26 + 32 : 0;

  const clientName = data.clientName.trim();
  context.font = "700 44px Segoe UI, Arial, sans-serif";
  const clientLines = wrapText(context, clientName, contentWidth);
  const tableTop =
    48 + 52 + clientLines.length * 58 + 48 + TOTAL_BOX_HEIGHT + 40 +
    48 + PAYMENT_SUMMARY_HEIGHT + 16 + paymentRowsHeight +
    (favorNoticeHeight ? favorNoticeHeight + 16 : 0) + 36 + 48;
  const tableHeight =
    PRODUCT_TABLE_HEADER_HEIGHT +
    productRows.reduce((total, row) => total + row.height, 0);
  const cardHeight = tableTop + tableHeight + 112;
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
  let y = cardY + 48;

  context.fillStyle = "#147d72";
  roundRect(context, contentX, y - 22, 12, 30, 6);
  context.fill();
  context.font = "700 22px Segoe UI, Arial, sans-serif";
  context.fillStyle = "#147d72";
  context.fillText("RESUMEN DE TU PEDIDO", contentX + 26, y);
  context.textAlign = "right";
  context.font = "700 18px Segoe UI, Arial, sans-serif";
  context.fillStyle = "#61736f";
  context.fillText(`No. de Pedido: ${data.internalNumber ?? "—"}`, contentRight, y);
  context.textAlign = "left";
  y += 52;

  context.font = "700 44px Segoe UI, Arial, sans-serif";
  context.fillStyle = "#172b2b";
  for (const line of clientLines) {
    context.fillText(line, contentX, y);
    y += 58;
  }

  context.font = "400 24px Segoe UI, Arial, sans-serif";
  context.fillStyle = "#667775";
  context.fillText(formatSpanishSellDate(data.sellDate), contentX, y + 4);
  y += 48;

  roundRect(context, contentX, y, contentWidth, TOTAL_BOX_HEIGHT, 20);
  context.fillStyle = "#173f3b";
  context.fill();
  context.font = "600 21px Segoe UI, Arial, sans-serif";
  context.fillStyle = "#c5e5dc";
  context.fillText("TOTAL DE ORDEN", contentX + 30, y + 42);
  context.font = "700 38px Segoe UI, Arial, sans-serif";
  context.fillStyle = "#ffffff";
  context.textAlign = "right";
  context.fillText(
    formatMoney(data.total, "MXN"),
    contentRight - 30,
    y + 78,
  );
  context.strokeStyle = "rgba(197, 229, 220, 0.28)";
  context.lineWidth = 1;
  context.beginPath();
  context.moveTo(contentX + 30, y + 100);
  context.lineTo(contentRight - 30, y + 100);
  context.stroke();
  context.textAlign = "left";
  context.textBaseline = "middle";
  context.font = "500 16px Segoe UI, Arial, sans-serif";
  context.fillStyle = "#a8c9c0";
  context.fillText("TOTAL DÓLARES", contentX + 30, y + 142);
  context.font = "600 18px Segoe UI, Arial, sans-serif";
  context.textAlign = "right";
  context.fillText(
    formatMoney(totalDollars, "USD"),
    contentRight - 30,
    y + 142,
  );
  context.textAlign = "left";
  context.textBaseline = "alphabetic";
  y += TOTAL_BOX_HEIGHT + 40;

  context.font = "700 26px Segoe UI, Arial, sans-serif";
  context.fillStyle = "#172b2b";
  context.fillText("Pagos", contentX, y + 26);
  y += 48;

  const paymentSummaryGap = 16;
  const paymentSummaryWidth = (contentWidth - paymentSummaryGap) / 2;
  const pendingSummary = {
    x: contentX + paymentSummaryWidth + paymentSummaryGap,
    label: "SALDO PENDIENTE (MXN)",
    amount: pendingBalance,
    fill: generatedFavorBalance ? "#f3f4f6" : "#fffbeb",
    stroke: generatedFavorBalance ? "#d1d5db" : "#fde68a",
    color: generatedFavorBalance ? "#6b7280" : "#92400e",
  };
  roundRect(context, contentX, y, paymentSummaryWidth, PAYMENT_SUMMARY_HEIGHT, 14);
  context.fillStyle = "#ecfdf3";
  context.fill();
  context.strokeStyle = "#bbf7d0";
  context.lineWidth = 1;
  context.stroke();
  context.textAlign = "left";
  context.textBaseline = "alphabetic";
  context.font = "700 15px Segoe UI, Arial, sans-serif";
  context.fillStyle = "#166534";
  context.fillText("TOTAL PAGADO (MXN)", contentX + 20, y + 30);
  drawPaidAmountLine(context, contentX + 20, y + 68, paymentSummaryWidth - 40, formatMoney(moneyPaid, "MXN"), "con dinero", "#dcfce7", "#166534");
  drawPaidAmountLine(context, contentX + 20, y + 112, paymentSummaryWidth - 40, formatMoney(favorPaid, "MXN"), "con saldo a favor", "#dbeafe", "#1d4ed8", "#bfdbfe");

  roundRect(context, pendingSummary.x, y, paymentSummaryWidth, PAYMENT_SUMMARY_HEIGHT, 14);
  context.fillStyle = pendingSummary.fill;
  context.fill();
  context.strokeStyle = pendingSummary.stroke;
  context.lineWidth = 1;
  context.stroke();
  context.textAlign = "left";
  context.textBaseline = "alphabetic";
  context.font = "700 15px Segoe UI, Arial, sans-serif";
  context.fillStyle = pendingSummary.color;
  context.fillText(pendingSummary.label, pendingSummary.x + 20, y + 34);
  context.font = "700 29px Segoe UI, Arial, sans-serif";
  context.fillText(formatMoney(pendingSummary.amount, "MXN"), pendingSummary.x + 20, y + 86);
  context.textAlign = "left";
  y += PAYMENT_SUMMARY_HEIGHT + 16;

  if (paymentRows.length === 0) {
    roundRect(context, contentX, y, contentWidth, paymentRowsHeight, 12);
    context.fillStyle = "#f3f4f6";
    context.fill();
    context.font = "400 17px Segoe UI, Arial, sans-serif";
    context.fillStyle = "#667775";
    context.fillText("No hay pagos registrados", contentX + 18, y + 40);
    y += paymentRowsHeight;
  } else {
    for (const payment of paymentRows) {
      roundRect(context, contentX, y, contentWidth, payment.height, 12);
      context.fillStyle = payment.favorApplied ? "#eff6ff" : "#f3f4f6";
      context.fill();
      context.strokeStyle = payment.favorApplied ? "#bfdbfe" : "#e5e7eb";
      context.lineWidth = 1;
      context.stroke();

      context.textBaseline = "top";
      context.textAlign = "left";
      context.font = "500 13px Segoe UI, Arial, sans-serif";
      context.fillStyle = "#667775";
      context.fillText(payment.date, contentX + 18, y + 12);
      context.font = "700 18px Segoe UI, Arial, sans-serif";
      context.fillStyle = payment.favorApplied ? "#1d4ed8" : "#243735";
      payment.typeLines.forEach((line, index) => {
        context.fillText(line, contentX + 18, y + 31 + index * 23);
      });
      context.font = "400 15px Segoe UI, Arial, sans-serif";
      context.fillStyle = "#667775";
      const descriptionTop = y + 31 + payment.typeLines.length * 23;
      payment.descriptionLines.forEach((line, index) => {
        context.fillText(line, contentX + 18, descriptionTop + index * 19);
      });
      context.textBaseline = "middle";
      context.textAlign = "right";
      context.font = "700 19px Segoe UI, Arial, sans-serif";
      context.fillStyle = payment.favorApplied ? "#1d4ed8" : "#374151";
      context.fillText(formatMoney(payment.amount, "MXN"), contentRight - 18, y + payment.height / 2);
      context.textBaseline = "alphabetic";
      context.textAlign = "left";
      y += payment.height + 10;
    }
    y -= 10;
  }

  if (favorNoticeHeight > 0) {
    y += 16;
    roundRect(context, contentX, y, contentWidth, favorNoticeHeight, 12);
    context.fillStyle = "#eff6ff";
    context.fill();
    context.strokeStyle = "#bfdbfe";
    context.lineWidth = 1;
    context.stroke();
    context.font = "600 17px Segoe UI, Arial, sans-serif";
    context.fillStyle = "#1e40af";
    context.textBaseline = "top";
    favorNoticeLines.forEach((line, index) => {
      context.fillText(line, contentX + 20, y + 16 + index * 26);
    });
    context.textBaseline = "alphabetic";
    y += favorNoticeHeight;
  }
  y += 36;

  context.font = "700 26px Segoe UI, Arial, sans-serif";
  context.fillStyle = "#172b2b";
  context.fillText("Productos", contentX, y + 26);
  y += 48;

  context.fillStyle = "#f1f6f4";
  context.fillRect(contentX, y, contentWidth, PRODUCT_TABLE_HEADER_HEIGHT);
  context.font = "700 14px Segoe UI, Arial, sans-serif";
  context.fillStyle = "#61736f";
  context.fillText("PRODUCTO", contentX + 18, y + 42);
  context.textAlign = "right";
  const unitPriceRight =
    contentX +
    productColumnWidth +
    quantityColumnWidth +
    unitPriceColumnWidth -
    14;
  const totalDollarsRight =
    unitPriceRight + totalDollarsColumnWidth;
  const totalMxnRight = contentRight - 14;
  context.textAlign = "center";
  context.fillText(
    "CANTIDAD",
    contentX + productColumnWidth + quantityColumnWidth / 2,
    y + 42,
  );
  context.textAlign = "right";
  context.fillText("PRECIO UNITARIO", unitPriceRight, y + 28);
  context.fillText("(USD)", unitPriceRight, y + 48);
  context.fillText("TOTAL", totalDollarsRight, y + 28);
  context.fillText("DÓLARES", totalDollarsRight, y + 48);
  context.fillText("TOTAL", totalMxnRight, y + 28);
  context.fillText("MXN", totalMxnRight, y + 48);
  context.textAlign = "left";
  y += PRODUCT_TABLE_HEADER_HEIGHT;

  const quantityX =
    contentX + productColumnWidth + quantityColumnWidth / 2;
  for (const row of productRows) {
    if (row.status === "CANCELADO") {
      context.fillStyle = "#fdeaea";
      context.fillRect(contentX, y, contentWidth, row.height);
    } else if (row.status === "ACTUALIZADO") {
      context.fillStyle = "#fff5cf";
      context.fillRect(contentX, y, contentWidth, row.height);
    }

    const textY = y + (row.height - row.nameLines.length * 32) / 2 + 22;
    const rowValueY = y + row.height / 2 + 6;
    context.font = "500 22px Segoe UI, Arial, sans-serif";
    context.fillStyle = "#243735";
    row.nameLines.forEach((line, index) => {
      context.fillText(line, contentX + 18, textY + index * 32);
    });

    context.font = "500 19px Segoe UI, Arial, sans-serif";
    context.fillStyle = "#455955";
    context.textAlign = "center";
    context.fillText(String(row.quantity), quantityX, rowValueY);
    context.textAlign = "right";
    context.font = "500 16px Segoe UI, Arial, sans-serif";
    context.fillText(
      formatMoney(row.unitPrice, "USD"),
      unitPriceRight,
      rowValueY,
    );
    context.fillText(
      formatMoney(row.totalDollars, "USD"),
      totalDollarsRight,
      rowValueY,
    );
    context.fillText(
      formatMoney(row.totalMxn, "MXN"),
      totalMxnRight,
      rowValueY,
    );
    context.textAlign = "left";

    y += row.height;
    context.strokeStyle = "#e7eeeb";
    context.lineWidth = 1;
    context.beginPath();
    context.moveTo(contentX, y);
    context.lineTo(contentRight, y);
    context.stroke();
  }

  context.font = "400 18px Segoe UI, Arial, sans-serif";
  context.fillStyle = "#82918d";
  context.textAlign = "center";
  context.fillText(
    "Gracias por tu compra",
    IMAGE_WIDTH / 2,
    canvas.height - OUTER_PADDING - 56,
  );
  context.textAlign = "left";

  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) {
        resolve(blob);
      } else {
        reject(new Error("Couldn't export the order image."));
      }
    }, "image/png");
  });
}
