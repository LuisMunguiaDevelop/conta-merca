import { useEffect, useMemo, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { createClient, getClients } from "../../clients/api/clientsApi";
import type { Client } from "../../clients/types";
import { getProducts } from "../../inventory/api/productsApi";
import type { Product } from "../../inventory/types";
import { addProductToClientOrders, createBulkSaveProgress, type BulkOrderClient } from "../../orders/api/ordersApi";
import { getSellDates } from "../../sell-dates/api/sellDatesApi";
import { AppIcon } from "../../../shared/components/AppIcon";
import { formatDate } from "../../../shared/utils/formatDate";

type PendingClient = BulkOrderClient & { name: string };

const MAX_QUANTITY = 99999;

function formatMoney(value: number) {
  return value.toLocaleString("en-US", { style: "currency", currency: "USD" });
}

function normalizeText(value: string) {
  return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toLocaleLowerCase();
}

function pluralize(count: number, singular: string, plural: string) {
  return `${count} ${count === 1 ? singular : plural}`;
}

function getErrorMessage(error: unknown, fallback: string) {
  if (error instanceof Error) return error.message;
  if (typeof error === "object" && error !== null && "message" in error && typeof error.message === "string") {
    return error.message;
  }
  return fallback;
}

function getSellDateIdFromHash() {
  return new URLSearchParams(window.location.hash.split("?")[1] ?? "").get("sellDateId") ?? "";
}

export function BulkOrderWizard() {
  const [step, setStep] = useState<1 | 2>(1);
  const sellDateId = getSellDateIdFromHash();
  const [sellDateLabel, setSellDateLabel] = useState("");
  const [products, setProducts] = useState<Product[]>([]);
  const [clients, setClients] = useState<Client[]>([]);
  const [productSearch, setProductSearch] = useState("");
  const [productQuery, setProductQuery] = useState("");
  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null);
  const [clientSearch, setClientSearch] = useState("");
  const [clientQuery, setClientQuery] = useState("");
  const [pending, setPending] = useState<PendingClient[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const saveProgress = useRef(createBulkSaveProgress());
  const [savedIds, setSavedIds] = useState<ReadonlySet<string>>(new Set());
  const [unconfirmedIds, setUnconfirmedIds] = useState<ReadonlySet<string>>(new Set());
  const [saveFailed, setSaveFailed] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [clientName, setClientName] = useState("");
  const [clientPhone, setClientPhone] = useState("");
  const [showNewClientForm, setShowNewClientForm] = useState(false);
  const [addingClient, setAddingClient] = useState(false);

  useEffect(() => {
    let active = true;
    Promise.all([getProducts(), getClients(), getSellDates()]).then(([productData, clientData, dates]) => {
      if (!active) return;
      setProducts(productData);
      setClients(clientData);
      const date = dates.find((item) => String(item.id) === sellDateId);
      if (date) setSellDateLabel(formatDate(date.date));
      else setLoadError("No se encontró la fecha de venta seleccionada.");
    }).catch((cause: unknown) => {
      if (active) setLoadError(getErrorMessage(cause, "No se pudieron cargar productos y clientes."));
    }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [sellDateId]);

  const matchingProducts = useMemo(() => {
    const query = normalizeText(productQuery);
    if (!query) return [];
    return products.filter((product) => normalizeText(product.name).includes(query));
  }, [products, productQuery]);
  const matchingClients = useMemo(() => {
    const query = normalizeText(clientQuery);
    if (!query) return [];
    return clients.filter((client) => normalizeText(client.name).includes(query));
  }, [clients, clientQuery]);
  const pendingIds = useMemo(() => new Set(pending.map((item) => item.clientId)), [pending]);
  const totalUnits = pending.reduce((sum, item) => sum + item.quantity, 0);
  const productLocked = pending.length > 0;
  const remainingCount = pending.filter((item) => !savedIds.has(item.clientId)).length;

  // Rows already sent can't change, or the retry would no longer match what was saved.
  function isLocked(clientId: string) {
    return savedIds.has(clientId) || unconfirmedIds.has(clientId);
  }

  function getSaveLabel() {
    if (saving) return "Guardando pedidos…";
    if (!pending.length) return "Agregar a pedidos";
    if (!saveFailed) return `Agregar a ${pluralize(pending.length, "pedido", "pedidos")}`;
    return remainingCount ? `Reintentar ${pluralize(remainingCount, "pedido", "pedidos")}` : "Terminar de guardar";
  }

  function addClient(client: Client) {
    setPending((current) => [...current, { clientId: client.id, name: client.name, quantity: 1 }]);
    setError(null);
  }

  function removeClient(clientId: string) {
    setPending((current) => current.filter((item) => item.clientId !== clientId));
  }

  function setQuantity(clientId: string, quantity: number) {
    const nextQuantity = Math.min(MAX_QUANTITY, Math.max(0, quantity));
    setPending((current) => current.map((item) => item.clientId === clientId ? { ...item, quantity: nextQuantity } : item));
  }

  // Results only change on Enter; emptying the field just hides them.
  function handleProductSearchChange(value: string) {
    setProductSearch(value);
    if (!value) setProductQuery("");
  }

  function handleClientSearchChange(value: string) {
    setClientSearch(value);
    if (!value) setClientQuery("");
  }

  function handleProductSearchKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key !== "Enter") return;
    event.preventDefault();
    setProductQuery(productSearch.trim());
  }

  function handleClientSearchKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key !== "Enter") return;
    event.preventDefault();
    setClientQuery(clientSearch.trim());
  }

  function openNewClientForm() {
    setClientName(clientSearch.trim());
    setClientPhone("");
    setShowNewClientForm(true);
  }

  async function handleCreateClient(event: FormEvent) {
    event.preventDefault();
    if (!clientName.trim()) return;
    setAddingClient(true);
    setError(null);
    try {
      const client = await createClient({ name: clientName.trim(), phone: clientPhone.trim() });
      setClients((current) => [...current, client].sort((a, b) => a.name.localeCompare(b.name)));
      addClient(client);
      setClientSearch("");
      setClientQuery("");
      setClientName("");
      setClientPhone("");
      setShowNewClientForm(false);
    } catch (addError) {
      setError(addError instanceof Error ? addError.message : "No se pudo crear el cliente.");
    } finally { setAddingClient(false); }
  }

  async function handleSave() {
    if (!selectedProduct || !pending.length) return;
    setSaving(true);
    setError(null);
    try {
      const result = await addProductToClientOrders(sellDateId, {
        productName: selectedProduct.name,
        unitPrice: selectedProduct.unit_price,
        quantity: 1,
      }, pending.map(({ clientId, quantity: clientQuantity }) => ({ clientId, quantity: clientQuantity })), saveProgress.current);
      const message = `${result.created + result.updated} pedidos actualizados para esta fecha de venta (${result.created} nuevos, ${result.updated} existentes).`;
      window.sessionStorage.setItem("sales-bulk-result", message);
      window.location.hash = `#/sales?sellDateId=${sellDateId}`;
    } catch (saveError) {
      const { savedClientIds, unconfirmed } = saveProgress.current;
      setSavedIds(new Set(savedClientIds));
      setUnconfirmedIds(new Set(unconfirmed.keys()));
      setSaveFailed(true);
      const reason = saveError instanceof TypeError
        ? "No se pudo conectar con el servidor."
        : getErrorMessage(saveError, "No se pudieron guardar los pedidos.");
      const message = /[.!?]$/.test(reason) ? reason : `${reason}.`;
      setError(savedClientIds.size || unconfirmed.size
        ? `${message} Pedidos guardados: ${savedClientIds.size} de ${pending.length}. Puedes reintentar: no se repetirá lo que ya se guardó.`
        : message);
    } finally { setSaving(false); }
  }

  return (
    <div className="content-card bulk-orders-page">
      <div className="content-card-header">
        <div>
          <p className="eyebrow">Fecha de venta {sellDateLabel}</p>
          <h2>Agregar producto a varios pedidos</h2>
          <p className="bulk-intro">Elige un producto y repártelo entre varios clientes de una sola vez.</p>
        </div>
        <button type="button" className="ghost" disabled={saving} onClick={() => { window.location.hash = `#/sales?sellDateId=${sellDateId}`; }}>Volver a Ventas</button>
      </div>

      {loading && <p className="table-message" role="status">Cargando productos y clientes…</p>}
      {loadError && <p className="table-message error" role="alert">{loadError}</p>}

      {!loading && !loadError && <>
        <ol className="bulk-stepper" aria-label="Pasos para agregar el producto">
          <li className={step === 1 ? "bulk-step active" : "bulk-step complete"} aria-current={step === 1 ? "step" : undefined}>
            <span aria-hidden="true">{step === 1 ? "1" : "✓"}</span><strong>Producto</strong>
          </li>
          <li className={step === 2 ? "bulk-step active" : "bulk-step"} aria-current={step === 2 ? "step" : undefined}>
            <span aria-hidden="true">2</span><strong>Clientes y cantidades</strong>
          </li>
        </ol>

        <div className="bulk-orders-content">
          {step === 1 && <section className="bulk-panel" aria-labelledby="bulk-product-title">
            <div className="bulk-panel-heading">
              <h3 id="bulk-product-title">¿Qué producto quieres agregar?</h3>
              <p>Escribe su nombre y presiona Enter para buscarlo.</p>
            </div>

            {productLocked && <p className="bulk-lock-note" role="status">
              Ya tienes {pluralize(pending.length, "cliente", "clientes")} en la lista. Para cambiar de producto, primero quítalos en el siguiente paso.
            </p>}

            <div className="bulk-search">
              <AppIcon name="search" />
              <input type="search" aria-label="Buscar producto" autoFocus value={productSearch} placeholder="Nombre del producto y Enter" onChange={(event) => handleProductSearchChange(event.target.value)} onKeyDown={handleProductSearchKeyDown} />
            </div>

            {matchingProducts.length > 0
              ? <ul className="bulk-options bulk-product-options" aria-label="Productos">
                {matchingProducts.map((product) => {
                  const selected = selectedProduct?.id === product.id;
                  return <li key={product.id}>
                    <button type="button" className={`bulk-option${selected ? " selected" : ""}`} aria-pressed={selected} disabled={productLocked && !selected} onClick={() => setSelectedProduct(product)}>
                      <span className="bulk-check" aria-hidden="true">{selected ? "✓" : ""}</span>
                      <span className="bulk-option-name">{product.name}</span>
                      <strong>{formatMoney(product.unit_price)}</strong>
                    </button>
                  </li>;
                })}
              </ul>
              : <div className="bulk-empty" role="status">
                {!products.length
                  ? <><strong>Aún no hay productos</strong><p>Agrega productos en Inventario para poder usarlos aquí.</p></>
                  : productQuery
                    ? <><strong>No encontramos “{productQuery}”</strong><p>Revisa el nombre o prueba con otra palabra.</p></>
                    : <><AppIcon name="search" /><strong>Busca un producto</strong><p>Los resultados aparecerán aquí.</p></>}
              </div>}

            <div className="bulk-actions">
              <p aria-live="polite">{selectedProduct
                ? <>Seleccionado: <strong>{selectedProduct.name}</strong></>
                : "Selecciona un producto para continuar."}</p>
              <button type="button" onClick={() => setStep(2)} disabled={!selectedProduct}>Continuar</button>
            </div>
          </section>}

          {step === 2 && selectedProduct && <>
            <div className="bulk-product-summary">
              <div>
                <span>Producto</span>
                <strong>{selectedProduct.name}</strong>
              </div>
              <p>{formatMoney(selectedProduct.unit_price)} por unidad</p>
            </div>

            <div className="bulk-columns">
              <section className="bulk-panel" aria-labelledby="bulk-clients-title">
                <div className="bulk-panel-heading">
                  <h3 id="bulk-clients-title">¿Para quiénes es?</h3>
                  <p>Escribe un nombre y presiona Enter. Luego toca un cliente para agregarlo o quitarlo.</p>
                </div>

                <div className="bulk-search">
                  <AppIcon name="search" />
                  <input type="search" aria-label="Buscar cliente" autoFocus value={clientSearch} placeholder="Nombre del cliente y Enter" onFocus={(event) => event.target.select()} onChange={(event) => handleClientSearchChange(event.target.value)} onKeyDown={handleClientSearchKeyDown} />
                </div>

                {matchingClients.length > 0
                  ? <ul className="bulk-options" aria-label="Clientes">
                    {matchingClients.map((client) => {
                      const added = pendingIds.has(client.id);
                      const saved = savedIds.has(client.id);
                      return <li key={client.id}>
                        <button type="button" className={`bulk-option${added ? " selected" : ""}`} aria-pressed={added} disabled={saving || isLocked(client.id)} onClick={() => added ? removeClient(client.id) : addClient(client)}>
                          <span className="bulk-check" aria-hidden="true">{added ? "✓" : ""}</span>
                          <span className="bulk-option-name">{client.name}</span>
                          <span className="bulk-option-hint">{saved ? "Guardado" : added ? "Agregado" : "Agregar"}</span>
                        </button>
                      </li>;
                    })}
                  </ul>
                  : <div className="bulk-empty" role="status">
                    {!clients.length
                      ? <><strong>Aún no hay clientes</strong><p>Crea el primero aquí mismo.</p></>
                      : clientQuery
                        ? <><strong>No encontramos “{clientQuery}”</strong><p>Puedes crearlo aquí mismo, sin perder tu lista.</p></>
                        : <><AppIcon name="person-search" /><strong>Busca un cliente</strong><p>Los resultados aparecerán aquí.</p></>}
                  </div>}

                {showNewClientForm
                  ? <form className="bulk-new-client" onSubmit={(event) => void handleCreateClient(event)}>
                    <h4>Nuevo cliente</h4>
                    <label>Nombre<input autoFocus value={clientName} onChange={(event) => setClientName(event.target.value)} required /></label>
                    <label>Teléfono (opcional)<input type="tel" value={clientPhone} onChange={(event) => setClientPhone(event.target.value)} /></label>
                    <div className="dialog-actions">
                      <button type="button" className="ghost" onClick={() => setShowNewClientForm(false)} disabled={addingClient}>Cancelar</button>
                      <button disabled={addingClient || saving || !clientName.trim()}>{addingClient ? "Agregando…" : "Crear y agregar"}</button>
                    </div>
                  </form>
                  : <button type="button" className="ghost bulk-add-new-client" onClick={openNewClientForm} disabled={saving}>
                    <AppIcon name="person-add" />
                    <span>Crear cliente nuevo</span>
                  </button>}
              </section>

              <section className="bulk-panel" aria-labelledby="bulk-pending-title">
                <div className="bulk-panel-heading">
                  <h3 id="bulk-pending-title">Tu lista{pending.length > 0 && <span className="bulk-count">{pending.length}</span>}</h3>
                  <p>Indica cuántas unidades lleva cada cliente.</p>
                </div>

                {pending.length > 0
                  ? <ul className="bulk-pending" aria-label="Clientes en la lista">
                    {pending.map((item) => {
                      const rowDisabled = saving || isLocked(item.clientId);
                      return <li key={item.clientId}>
                        <div className="bulk-pending-client">
                          <strong>{item.name}</strong>
                          <span>{formatMoney(item.quantity * selectedProduct.unit_price)}{savedIds.has(item.clientId) ? " · Guardado ✓" : unconfirmedIds.has(item.clientId) ? " · Por confirmar" : ""}</span>
                        </div>
                        <div className="bulk-quantity" role="group" aria-label={`Cantidad para ${item.name}`}>
                          <button type="button" aria-label={`Restar una unidad a ${item.name}`} disabled={rowDisabled || item.quantity <= 0} onClick={() => setQuantity(item.clientId, item.quantity - 1)}>−</button>
                          <input
                            type="text"
                            inputMode="numeric"
                            aria-label={`Unidades para ${item.name}`}
                            value={item.quantity}
                            disabled={rowDisabled}
                            onFocus={(event) => event.target.select()}
                            onChange={(event) => setQuantity(item.clientId, Number(event.target.value.replace(/\D/g, "")))}
                            onKeyDown={(event) => {
                              if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return;
                              event.preventDefault();
                              setQuantity(item.clientId, item.quantity + (event.key === "ArrowUp" ? 1 : -1));
                            }}
                          />
                          <button type="button" aria-label={`Sumar una unidad a ${item.name}`} disabled={rowDisabled || item.quantity >= MAX_QUANTITY} onClick={() => setQuantity(item.clientId, item.quantity + 1)}>+</button>
                        </div>
                        <button type="button" className="bulk-remove" aria-label={`Quitar a ${item.name}`} title="Quitar" disabled={rowDisabled} onClick={() => removeClient(item.clientId)}><AppIcon name="close" /></button>
                      </li>;
                    })}
                  </ul>
                  : <div className="bulk-empty">
                    <AppIcon name="person-add" />
                    <strong>Tu lista está vacía</strong>
                    <p>Los clientes que agregues aparecerán aquí.</p>
                  </div>}

                {pending.length > 0 && <div className="bulk-total" aria-live="polite">
                  {pluralize(totalUnits, "unidad", "unidades")} en total
                </div>}
              </section>
            </div>

            {error && <p className="error" role="alert">{error}</p>}

            <div className="bulk-actions">
              <button type="button" className="ghost" onClick={() => setStep(1)} disabled={saving}>Volver al producto</button>
              <button type="button" onClick={() => void handleSave()} disabled={!pending.length || saving}>
                {getSaveLabel()}
              </button>
            </div>
          </>}
        </div>
      </>}
    </div>
  );
}
