import { useEffect, useMemo, useRef, useState } from "react";
import { createClient, getClients } from "../../clients/api/clientsApi";
import type { Client } from "../../clients/types";
import { createProduct, getProducts, updateProduct } from "../../inventory/api/productsApi";
import type { Product } from "../../inventory/types";
import {
  addProductToClientOrders,
  createBulkSaveProgress,
  getProductLinesForSellDate,
  type SellDateProductLine,
} from "../../orders/api/ordersApi";
import { getSellDates } from "../../sell-dates/api/sellDatesApi";
import { AppIcon } from "../../../shared/components/AppIcon";
import { formatDate } from "../../../shared/utils/formatDate";
import { MAX_QUANTITY, formatMoney, getErrorMessage, getSellDateIdFromHash, pluralize } from "../utils/bulkOrderHelpers";
import {
  classifyRows,
  findSimilarNames,
  normalizeName,
  parseWhatsAppOrderList,
  type ListRow,
  type ParsedList,
  type RowStatus,
} from "../utils/whatsappOrderList";

const EXAMPLE = `TENIS GUESS DAMA CAFES  $29
@Dora Ortuño ESTAFETA  12
@Marvin Romo DHL  60`;

function findProduct(products: Product[], name: string, price: number | null): Product | null {
  const matches = products.filter((product) => normalizeName(product.name) === normalizeName(name));
  return matches.find((product) => product.unit_price === price) ?? (matches.length === 1 ? matches[0] : null);
}

function linesOfProduct(lines: SellDateProductLine[], productName: string) {
  return lines.filter((line) => normalizeName(line.productName) === normalizeName(productName));
}

function isAlreadyInOrder(status: RowStatus | undefined) {
  return status?.kind === "registered" || status?.kind === "cancelled";
}

function describeRegistered(row: ListRow, status: RowStatus | undefined, price: number | null) {
  if (status?.kind === "cancelled") return "Este producto está cancelado en su orden. Si lo quiere de nuevo, cámbialo en la orden.";
  if (status?.kind !== "registered") return "";
  const priceNote = price !== null && status.prices.some((value) => value !== price)
    ? ` Se registró a ${status.prices.map(formatMoney).join(" y ")}.`
    : "";
  if (row.quantity === null || row.quantity === status.quantity) {
    return `Ya tiene ${pluralize(status.quantity, "unidad", "unidades")}.${priceNote}`;
  }
  return `Tiene ${status.quantity}, la lista dice ${row.quantity}. Corrígelo en la orden.${priceNote}`;
}

export function WhatsAppOrderImport() {
  const sellDateId = getSellDateIdFromHash();
  const [sellDateLabel, setSellDateLabel] = useState("");
  const [hasExchangeRate, setHasExchangeRate] = useState(true);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [text, setText] = useState("");
  const [list, setList] = useState<ParsedList | null>(null);
  const [products, setProducts] = useState<Product[]>([]);
  const [clients, setClients] = useState<Client[]>([]);
  const [lines, setLines] = useState<SellDateProductLine[]>([]);
  const [productId, setProductId] = useState<number | null>(null);
  const [keepInventoryPrice, setKeepInventoryPrice] = useState(false);
  const [busy, setBusy] = useState<"review" | "product" | "save" | null>(null);
  const [confirmingDiscard, setConfirmingDiscard] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saveFailed, setSaveFailed] = useState(false);
  const [savedIds, setSavedIds] = useState<ReadonlySet<string>>(new Set());
  const [unconfirmedIds, setUnconfirmedIds] = useState<ReadonlySet<string>>(new Set());
  const saveProgress = useRef(createBulkSaveProgress());
  const createdClients = useRef(0);

  useEffect(() => {
    let active = true;
    getSellDates().then((dates) => {
      if (!active) return;
      const date = dates.find((item) => String(item.id) === sellDateId);
      if (!date) {
        setLoadError("No se encontró la fecha de venta seleccionada.");
        return;
      }
      setSellDateLabel(formatDate(date.date));
      setHasExchangeRate(date.change_value !== null);
    }).catch((cause: unknown) => {
      if (active) setLoadError(getErrorMessage(cause, "No se pudo cargar la fecha de venta."));
    }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [sellDateId]);

  const product = products.find((item) => item.id === productId) ?? null;
  const productName = product?.name ?? list?.productName ?? "";
  const listPrice = list?.price ?? null;
  const priceDiffers = product !== null && listPrice !== null && product.unit_price !== listPrice;
  const productReady = product !== null && (!priceDiffers || keepInventoryPrice);
  const sameNameProducts = useMemo(
    () => list ? products.filter((item) => normalizeName(item.name) === normalizeName(list.productName)) : [],
    [products, list],
  );
  const similarProducts = useMemo(
    () => list && !sameNameProducts.length ? findSimilarNames(list.productName, products) : [],
    [products, list, sameNameProducts],
  );
  const statuses = useMemo(
    () => classifyRows(list?.rows ?? [], clients, linesOfProduct(lines, productName)),
    [list, clients, lines, productName],
  );
  const similarClients = useMemo(() => new Map((list?.rows ?? []).map((row) => [
    row.id,
    findSimilarNames(row.name, clients, { sameFirstWord: true }),
  ])), [list, clients]);

  const rows = list?.rows ?? [];
  const registeredRows = rows.filter((row) => isAlreadyInOrder(statuses.get(row.id)));
  const pendingRows = rows.filter((row) => !isAlreadyInOrder(statuses.get(row.id)));
  const readyRows = pendingRows.filter((row) => statuses.get(row.id)?.kind === "add");
  const problemCount = pendingRows.length - readyRows.length + (list?.unrecognized.length ?? 0);
  const totalUnits = pendingRows.reduce((sum, row) => sum + (row.quantity ?? 0), 0);
  const changedCount = registeredRows.filter((row) => {
    const status = statuses.get(row.id);
    return status?.kind === "registered" && row.quantity !== null && row.quantity !== status.quantity;
  }).length;
  const saving = busy === "save";
  // Once something was sent, the product must stay the same or a retry wouldn't match it.
  const partlySaved = savedIds.size > 0 || unconfirmedIds.size > 0;
  const canSave = productReady && readyRows.length > 0 && problemCount === 0 && hasExchangeRate && busy === null;

  function updateRows(update: (current: ListRow[]) => ListRow[]) {
    setList((current) => current && { ...current, rows: update(current.rows) });
    setError(null);
  }

  function setQuantity(rowId: string, quantity: number) {
    const nextQuantity = Math.min(MAX_QUANTITY, Math.max(0, quantity));
    updateRows((current) => current.map((row) => row.id === rowId ? { ...row, quantity: nextQuantity } : row));
  }

  function mergeRepeated(firstRowId: string) {
    const repeated = new Set(rows.filter((row) => {
      const status = statuses.get(row.id);
      return status?.kind === "repeated" && status.firstRowId === firstRowId;
    }).map((row) => row.id));
    const total = rows.filter((row) => repeated.has(row.id)).reduce((sum, row) => sum + (row.quantity ?? 0), 0);
    updateRows((current) => current
      .filter((row) => row.id === firstRowId || !repeated.has(row.id))
      .map((row) => row.id === firstRowId ? { ...row, quantity: Math.min(MAX_QUANTITY, total) } : row));
  }

  async function handleReview() {
    const result = parseWhatsAppOrderList(text);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    setBusy("review");
    setError(null);
    try {
      const [productData, clientData, lineData] = await Promise.all([
        getProducts(), getClients(), getProductLinesForSellDate(sellDateId),
      ]);
      setProducts(productData);
      setClients(clientData);
      setLines(lineData);
      setProductId(findProduct(productData, result.list.productName, result.list.price)?.id ?? null);
      setKeepInventoryPrice(false);
      setList(result.list);
    } catch (cause) {
      setError(getErrorMessage(cause, "No se pudo revisar la lista."));
    } finally { setBusy(null); }
  }

  function handleEditMessage() {
    setList(null);
    setSaveFailed(false);
    setError(null);
    setConfirmingDiscard(false);
  }

  function handleDiscard() {
    handleEditMessage();
    setText("");
  }

  async function handleCreateProduct() {
    if (!list || list.price === null) return;
    setBusy("product");
    setError(null);
    try {
      // It may have been added since the review, or by an attempt whose answer never arrived.
      const current = await getProducts();
      const existing = findProduct(current, list.productName, list.price);
      const created = existing ?? await createProduct({ name: list.productName, unit_price: list.price });
      setProducts(existing ? current : [...current, created]);
      setProductId(created.id);
    } catch (cause) {
      setError(getErrorMessage(cause, "No se pudo agregar el producto."));
    } finally { setBusy(null); }
  }

  async function handleUpdatePrice() {
    if (!product || listPrice === null) return;
    setBusy("product");
    setError(null);
    try {
      const updated = await updateProduct(product.id, { name: product.name, unit_price: listPrice });
      setProducts((current) => current.map((item) => item.id === updated.id ? updated : item));
    } catch (cause) {
      setError(getErrorMessage(cause, "No se pudo actualizar el precio."));
    } finally { setBusy(null); }
  }

  async function handleSave() {
    if (!canSave || !product || !list) return;
    const progress = saveProgress.current;
    setBusy("save");
    setError(null);
    try {
      const [freshClients, freshLines] = await Promise.all([getClients(), getProductLinesForSellDate(sellDateId)]);
      // Rows this save already sent now have the product too; they aren't a change made by someone else.
      const otherLines = freshLines.filter((line) =>
        !progress.savedClientIds.has(line.clientId) && !progress.unconfirmed.has(line.clientId));
      setClients(freshClients);
      setLines(otherLines);
      const freshStatuses = classifyRows(list.rows, freshClients, linesOfProduct(otherLines, product.name));
      if (readyRows.some((row) => freshStatuses.get(row.id)?.kind !== "add")) {
        setError("Los pedidos o clientes cambiaron mientras revisabas. Ya actualizamos la lista: revísala y vuelve a guardar.");
        return;
      }

      const orderClients: { clientId: string; quantity: number }[] = [];
      for (const row of readyRows) {
        const status = freshStatuses.get(row.id);
        let clientId = status?.kind === "add" ? status.clientId : null;
        if (!clientId) {
          const client = await createClient({ name: row.name, phone: "" });
          clientId = client.id;
          createdClients.current += 1;
          setClients((current) => [...current, client]);
        }
        const savedClientId = clientId;
        setList((current) => current && {
          ...current,
          rows: current.rows.map((item) => item.id === row.id ? { ...item, clientId: savedClientId } : item),
        });
        orderClients.push({ clientId, quantity: row.quantity ?? 0 });
      }

      const result = await addProductToClientOrders(sellDateId, {
        productName: product.name,
        unitPrice: product.unit_price,
        quantity: 1,
      }, orderClients, progress);
      const clientNote = createdClients.current
        ? ` Se ${createdClients.current === 1 ? "creó 1 cliente" : `crearon ${createdClients.current} clientes`}.`
        : "";
      window.sessionStorage.setItem(
        "sales-bulk-result",
        `${product.name}: ${pluralize(result.created + result.updated, "pedido actualizado", "pedidos actualizados")} para esta fecha de venta (${result.created} nuevos, ${result.updated} existentes).${clientNote}`,
      );
      window.location.hash = `#/sales?sellDateId=${sellDateId}`;
    } catch (cause) {
      setSavedIds(new Set(progress.savedClientIds));
      setUnconfirmedIds(new Set(progress.unconfirmed.keys()));
      setSaveFailed(true);
      const reason = cause instanceof TypeError
        ? "No se pudo conectar con el servidor."
        : getErrorMessage(cause, "No se pudieron guardar los pedidos.");
      const message = /[.!?]$/.test(reason) ? reason : `${reason}.`;
      setError(`${message} Pedidos guardados: ${progress.savedClientIds.size} de ${readyRows.length}. Puedes reintentar: no se repetirá lo que ya se guardó.`);
    } finally { setBusy(null); }
  }

  function getSaveHint() {
    if (!hasExchangeRate) return "Esta fecha de venta no tiene tipo de cambio. Agrégalo antes de guardar.";
    if (!productReady) return "Primero resuelve el producto.";
    if (problemCount) return `${pluralize(problemCount, "renglón necesita", "renglones necesitan")} corrección.`;
    if (!pendingRows.length) return "No hay nada nuevo que agregar.";
    return `${pluralize(totalUnits, "unidad", "unidades")} · ${formatMoney(totalUnits * (product?.unit_price ?? 0))}`;
  }

  function getSaveLabel() {
    if (saving) return "Guardando pedidos…";
    if (saveFailed) return "Reintentar";
    return pendingRows.length ? `Agregar a ${pluralize(pendingRows.length, "pedido", "pedidos")}` : "Agregar a pedidos";
  }

  function renderRowNote(row: ListRow, status: RowStatus | undefined, locked: boolean) {
    if (!status) return null;
    if (locked) return <span>{row.clientId && savedIds.has(row.clientId) ? "Guardado ✓" : "Por confirmar"}</span>;
    if (status.kind === "no-name") return <span className="wa-tag warning">No trae nombre. Edita el mensaje o quítalo.</span>;
    if (status.kind === "repeated") {
      return <>
        <span className="wa-tag warning">Repetido en la lista. Suma las cantidades o quita uno.</span>
        {status.isFirst && <div className="wa-choices">
          <button type="button" className="ghost" disabled={busy !== null} onClick={() => mergeRepeated(row.id)}>Sumar cantidades</button>
        </div>}
      </>;
    }

    const ambiguous = status.kind === "ambiguous";
    const similar = similarClients.get(row.id) ?? [];
    const options = ambiguous ? clients.filter((client) => status.candidateIds.includes(client.id)) : similar;
    const matchedId = ambiguous ? null : status.clientId;
    const linkedName = row.clientId ? clients.find((client) => client.id === row.clientId)?.name : undefined;
    const chosenByUser = linkedName !== undefined && (normalizeName(linkedName) !== normalizeName(row.name)
      || clients.filter((client) => normalizeName(client.name) === normalizeName(row.name)).length > 1);
    return <>
      {status.kind === "no-quantity" && <span className="wa-tag warning">Falta la cantidad</span>}
      {ambiguous && <span className="wa-tag warning">Hay {options.length} clientes con este nombre. Elige cuál es.</span>}
      {!ambiguous && !matchedId && <span className="wa-tag">Cliente nuevo: se creará al guardar</span>}
      {chosenByUser && <span>Se agregará a {linkedName}. <button type="button" className="wa-link" disabled={busy !== null} onClick={() => updateRows((current) => current.map((item) => item.id === row.id ? { ...item, clientId: null } : item))}>Cambiar</button></span>}
      {!matchedId && options.length > 0 && <select
        className="wa-select"
        aria-label={`Cliente para ${row.name}`}
        value=""
        disabled={busy !== null}
        onChange={(event) => {
          const clientId = event.target.value;
          updateRows((current) => current.map((item) => item.id === row.id ? { ...item, clientId } : item));
        }}
      >
        <option value="">{ambiguous ? "Elige un cliente" : "¿Ya existe con otro nombre?"}</option>
        {options.map((client) => <option key={client.id} value={client.id}>
          {client.name}{client.phone ? ` · ${client.phone}` : ambiguous ? ` · cliente ${client.id}` : ""}
        </option>)}
      </select>}
    </>;
  }

  function renderProduct() {
    if (!list) return null;
    if (product && productReady) {
      return <div className="bulk-product-summary">
        <div>
          <span>✓ Producto en inventario</span>
          <strong>{product.name}</strong>
        </div>
        <p>{formatMoney(product.unit_price)} por unidad{listPrice === null ? " (la lista no trae precio)" : ""}</p>
      </div>;
    }
    if (product && listPrice !== null) {
      return <div className="bulk-lock-note wa-notice" role="status">
        <p><strong>{product.name}</strong> tiene otro precio. Inventario: <strong>{formatMoney(product.unit_price)}</strong>. Lista: <strong>{formatMoney(listPrice)}</strong>.</p>
        <div className="wa-choices">
          <button type="button" disabled={busy !== null} onClick={() => void handleUpdatePrice()}>{busy === "product" ? "Actualizando…" : `Actualizar inventario a ${formatMoney(listPrice)}`}</button>
          <button type="button" className="ghost" disabled={busy !== null} onClick={() => setKeepInventoryPrice(true)}>Usar {formatMoney(product.unit_price)}</button>
        </div>
        <p>El inventario se actualiza al presionar el botón. Los pedidos anteriores no cambian.</p>
      </div>;
    }
    const options = sameNameProducts.length ? sameNameProducts : similarProducts;
    return <div className="bulk-lock-note wa-notice" role="status">
      {sameNameProducts.length
        ? <p>Hay varios productos llamados <strong>{list.productName}</strong>{listPrice !== null && ` y ninguno cuesta ${formatMoney(listPrice)}`}. Elige cuál usar.</p>
        : <>
          <p><strong>{list.productName}</strong> no existe en tu inventario.</p>
          {list.price === null
            ? <p>La lista no trae precio. Edita el mensaje y agrégalo, por ejemplo: {list.productName} $29.</p>
            : <div className="wa-choices">
              <button type="button" disabled={busy !== null} onClick={() => void handleCreateProduct()}>{busy === "product" ? "Agregando…" : `Agregar al inventario a ${formatMoney(list.price)}`}</button>
            </div>}
          {options.length > 0 && <p>¿O es uno de estos?</p>}
        </>}
      {options.length > 0 && <div className="wa-choices">
        {options.map((item) => <button key={item.id} type="button" className="ghost" disabled={busy !== null} onClick={() => setProductId(item.id)}>{item.name} · {formatMoney(item.unit_price)}</button>)}
      </div>}
    </div>;
  }

  return (
    <div className="content-card bulk-orders-page">
      <div className="content-card-header">
        <div>
          <p className="eyebrow">Fecha de venta {sellDateLabel}</p>
          <h2>Pegar lista de WhatsApp</h2>
          <p className="bulk-intro">{list ? "Revisa la lista. Los pedidos se guardan hasta que tú lo confirmes." : "Copia el mensaje con el producto y sus clientes, y pégalo aquí."}</p>
        </div>
        <button type="button" className="ghost" disabled={saving} onClick={() => { window.location.hash = `#/sales?sellDateId=${sellDateId}`; }}>Volver a Ventas</button>
      </div>

      {loading && <p className="table-message" role="status">Cargando fecha de venta…</p>}
      {loadError && <p className="table-message error" role="alert">{loadError}</p>}

      {!loading && !loadError && <div className="bulk-orders-content">
        {!list && <section className="bulk-panel">
          <textarea className="wa-paste" aria-label="Mensaje de WhatsApp" autoFocus value={text} placeholder={EXAMPLE} disabled={busy !== null} onChange={(event) => { setText(event.target.value); setError(null); }} />
          {error && <p className="error" role="alert">{error}</p>}
          <div className="bulk-actions">
            <p>Un producto por mensaje. Todavía no se guarda nada.</p>
            <button type="button" disabled={!text.trim() || busy !== null} onClick={() => void handleReview()}>{busy === "review" ? "Revisando…" : "Revisar lista"}</button>
          </div>
        </section>}

        {list && <>
          {renderProduct()}

          {registeredRows.length > 0 && !partlySaved && <p className="bulk-lock-note" role="status">
            <strong>{registeredRows.length} de {rows.length} clientes ya tienen este producto en esta fecha.</strong>{" "}
            {pendingRows.length ? `Solo se agregará lo nuevo: ${pluralize(pendingRows.length, "cliente", "clientes")}.` : "No hay clientes nuevos."}
            {changedCount > 0 && ` ${pluralize(changedCount, "cliente viene", "clientes vienen")} con otra cantidad.`}
          </p>}

          {list.unrecognized.length > 0 && <section className="bulk-lock-note wa-notice" aria-label="Renglones no reconocidos">
            <p><strong>No entendimos estos renglones.</strong> Si son clientes, edita el mensaje y ponles @ al inicio. Si no, quítalos.</p>
            {list.unrecognized.map((line) => <div key={line.id} className="wa-static-row">
              <span>{line.text}</span>
              <button type="button" className="bulk-remove" aria-label={`Quitar renglón ${line.text}`} title="Quitar" disabled={busy !== null} onClick={() => setList({ ...list, unrecognized: list.unrecognized.filter((item) => item.id !== line.id) })}><AppIcon name="close" /></button>
            </div>)}
          </section>}

          <section className="bulk-panel" aria-labelledby="wa-pending-title">
            <div className="bulk-panel-heading">
              <h3 id="wa-pending-title">Se van a agregar<span className="bulk-count">{pendingRows.length}</span></h3>
              <p>Puedes cambiar cantidades o quitar clientes antes de guardar.</p>
            </div>
            {pendingRows.length > 0
              ? <ul className="bulk-pending wa-rows">
                {pendingRows.map((row) => {
                  const status = statuses.get(row.id);
                  const locked = row.clientId !== null && (savedIds.has(row.clientId) || unconfirmedIds.has(row.clientId));
                  const disabled = busy !== null || locked;
                  const quantity = row.quantity ?? 0;
                  const label = row.name || "cliente sin nombre";
                  return <li key={row.id}>
                    <div className="bulk-pending-client">
                      <strong>{label}</strong>
                      {renderRowNote(row, status, locked)}
                    </div>
                    <div className="bulk-quantity" role="group" aria-label={`Cantidad para ${label}`}>
                      <button type="button" aria-label={`Restar una unidad a ${label}`} disabled={disabled || quantity <= 0} onClick={() => setQuantity(row.id, quantity - 1)}>−</button>
                      <input
                        type="text"
                        inputMode="numeric"
                        aria-label={`Unidades para ${label}`}
                        value={row.quantity ?? ""}
                        disabled={disabled}
                        onFocus={(event) => event.target.select()}
                        onChange={(event) => setQuantity(row.id, Number(event.target.value.replace(/\D/g, "")))}
                      />
                      <button type="button" aria-label={`Sumar una unidad a ${label}`} disabled={disabled || quantity >= MAX_QUANTITY} onClick={() => setQuantity(row.id, quantity + 1)}>+</button>
                    </div>
                    <button type="button" className="bulk-remove" aria-label={`Quitar a ${label}`} title="Quitar" disabled={disabled} onClick={() => updateRows((current) => current.filter((item) => item.id !== row.id))}><AppIcon name="close" /></button>
                  </li>;
                })}
              </ul>
              : <div className="bulk-empty"><strong>No hay nada nuevo que agregar</strong><p>{registeredRows.length ? "Todos los clientes de la lista ya tienen este producto." : "Quitaste todos los clientes de la lista."}</p></div>}
          </section>

          {registeredRows.length > 0 && <section className="bulk-panel" aria-labelledby="wa-registered-title">
            <div className="bulk-panel-heading">
              <h3 id="wa-registered-title">Ya registrados<span className="bulk-count">{registeredRows.length}</span></h3>
              <p>No se agregarán ni se modificarán.</p>
            </div>
            <ul className="bulk-pending wa-rows">
              {registeredRows.map((row) => {
                const status = statuses.get(row.id);
                const attention = status?.kind === "cancelled" || (status?.kind === "registered" && row.quantity !== null && row.quantity !== status.quantity);
                return <li key={row.id}>
                  <div className="bulk-pending-client">
                    <strong>{row.name}</strong>
                    <span className={attention ? "wa-tag warning" : undefined}>{describeRegistered(row, status, product?.unit_price ?? listPrice)}</span>
                  </div>
                </li>;
              })}
            </ul>
          </section>}

          {error && <p className="error" role="alert">{error}</p>}

          <div className="bulk-actions">
            {confirmingDiscard
              ? <div className="wa-choices" role="group" aria-label="Confirmar descarte">
                <span>¿Descartar esta lista?</span>
                <button type="button" className="ghost danger-ghost" onClick={handleDiscard} disabled={busy !== null}>Sí, descartar</button>
                <button type="button" className="ghost" onClick={() => setConfirmingDiscard(false)}>No</button>
              </div>
              : <div className="wa-choices">
                <button type="button" className="ghost" onClick={handleEditMessage} disabled={busy !== null || partlySaved}>Editar mensaje</button>
                <button type="button" className="ghost" onClick={() => setConfirmingDiscard(true)} disabled={busy !== null || partlySaved}>Descartar lista</button>
              </div>}
            <div className="wa-choices">
              <p aria-live="polite">{getSaveHint()}</p>
              <button type="button" onClick={() => void handleSave()} disabled={!canSave}>{getSaveLabel()}</button>
            </div>
          </div>
        </>}
      </div>}
    </div>
  );
}
