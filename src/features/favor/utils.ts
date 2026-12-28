import { formatDate } from "../../shared/utils/formatDate";

export function formatFavorAmount(value: number) {
  return `$${value.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} MXN`;
}

/** Internal numbers restart on every sell date, so the date is needed to identify the order. */
export function describeOrder(orderId: string, internalNumber: number | null, sellDate: string | null) {
  const name = internalNumber === null ? `pedido con id ${orderId}` : `pedido ${internalNumber}`;
  return sellDate ? `${name} del ${formatDate(sellDate)}` : name;
}
