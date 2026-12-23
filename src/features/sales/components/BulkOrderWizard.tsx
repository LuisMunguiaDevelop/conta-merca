import { useEffect, useMemo, useState, type FormEvent } from "react";
import { createClient, getClients } from "../../clients/api/clientsApi";
import type { Client } from "../../clients/types";
import { getProducts } from "../../inventory/api/productsApi";
import type { Product } from "../../inventory/types";
import { addProductToClientOrders, type BulkOrderClient } from "../../orders/api/ordersApi";
import { getSellDates } from "../../sell-dates/api/sellDatesApi";
import { formatDate } from "../../../shared/utils/formatDate";

type PendingClient = BulkOrderClient & { name: string };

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
      else setError("No se encontrÃ³ la fecha de venta seleccionada.");
    }).catch((loadError: unknown) => {
      if (active) setError(loadError instanceof Error ? loadError.message : "No se pudieron cargar productos y clientes.");
    }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [sellDateId]);

  const matchingProducts = useMemo(() => products.filter((product) =>
    product.name.toLocaleLowerCase().includes(productQuery.trim().toLocaleLowerCase()),
  ), [products, productQuery]);
  const matchingClients = useMemo(() => clients.filter((client) =>
    client.name.toLocaleLowerCase().includes(clientQuery.trim().toLocaleLowerCase()) &&
    !pending.some((item) => item.clientId === client.id),
  ), [clients, clientQuery, pending]);

  function addClient(client: Client) {
    setPending((current) => [...current, { clientId: client.id, name: client.name, quantity: 1 }]);
    setClientSearch("");
    setClientQuery("");
    setError(null);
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
      }, pending.map(({ clientId, quantity: clientQuantity }) => ({ clientId, quantity: clientQuantity })));
      const message = `${result.created + result.updated} pedidos actualizados para esta fecha de venta (${result.created} nuevos, ${result.updated} existentes).`;
      window.sessionStorage.setItem("sales-bulk-result", message);
      window.location.hash = `#/sales?sellDateId=${sellDateId}`;
    } catch (saveError) {
      setError(getErrorMessage(saveError, "No se pudieron guardar los pedidos."));
    } finally { setSaving(false); }
  }

  return (
    
      <div className="content-card bulk-orders-page">
        <div className="content-card-header">
          <div><p className="eyebrow">Fecha de venta {sellDateLabel}</p><h2>Agregar producto a varios pedidos</h2></div>
          <button type="button" className="ghost" onClick={() => { window.location.hash = `#/sales?sellDateId=${sellDateId}`; }}>Volver a Ventas</button>
        </div>
        <div className="bulk-stepper" aria-label="Pasos para crear pedidos"><div className={step === 1 ? "bulk-step active" : "bulk-step complete"}><span>1</span><strong>Producto</strong></div><div className={step === 2 ? "bulk-step active" : "bulk-step"}><span>2</span><strong>Clientes</strong></div></div>
        {loading ? <p className="table-message" role="status">Cargando productos y clientesâ€¦</p> : <div className="bulk-orders-content">
          {step === 1 && <section className="bulk-panel">
            <h3>Selecciona un producto</h3>
            <label>Buscar producto <input type="search" value={productSearch} placeholder="Escribe el nombre y presiona Enter" onChange={(event) => setProductSearch(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); setProductQuery(productSearch); } }} /></label>
            {productQuery && <div className="bulk-results">{matchingProducts.map((product) => <button type="button" className={`bulk-result${selectedProduct?.id === product.id ? " selected" : ""}`} key={product.id} disabled={pending.length > 0 && selectedProduct?.id !== product.id} onClick={() => setSelectedProduct(product)}><span>{product.name}</span><strong>{product.unit_price.toLocaleString("en-US", { style: "currency", currency: "USD" })}</strong></button>)}{matchingProducts.length === 0 && <p>No se encontraron productos.</p>}</div>}
            {selectedProduct && <p className="banner">Seleccionado: {selectedProduct.name} - {selectedProduct.unit_price.toLocaleString("en-US", { style: "currency", currency: "USD" })}</p>}
            {pending.length > 0 && <p className="bulk-product-lock-note" role="status">El producto estÃ¡ bloqueado mientras haya clientes en la lista. Quita todos los clientes para elegir otro producto.</p>}
            <button type="button" onClick={() => setStep(2)} disabled={!selectedProduct}>Continuar</button>
          </section>
          }
          {step === 2 && selectedProduct && <section className="bulk-panel">
            <h3>Agrega clientes y cantidades</h3><p className="banner">Producto: {selectedProduct.name} · {selectedProduct.unit_price.toLocaleString("en-US", { style: "currency", currency: "USD" })} por unidad</p>
            <button type="button" className="ghost bulk-add-new-client" onClick={() => { setClientName(clientSearch.trim()); setClientPhone(""); setShowNewClientForm(true); }}>Agregar cliente nuevo</button>
            <div className="bulk-client-search-row">
              <label>Buscar cliente <input type="search" value={clientSearch} placeholder="Escribe el nombre y presiona Enter" onChange={(event) => setClientSearch(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); setClientQuery(clientSearch); } }} /></label>
            </div>
            {clientQuery && <div className="bulk-results">{matchingClients.map((client) => <button type="button" className="bulk-result" key={client.id} onClick={() => addClient(client)}><span>{client.name}</span><span>Agregar</span></button>)}{matchingClients.length === 0 && <p>No se encontraron clientes para esa bÃºsqueda.</p>}</div>}
            {showNewClientForm && <form className="bulk-new-client" onSubmit={(event) => void handleCreateClient(event)}><h4>Nuevo cliente</h4><label>Nombre<input value={clientName} onChange={(event) => setClientName(event.target.value)} required /></label><label>TelÃ©fono<input value={clientPhone} onChange={(event) => setClientPhone(event.target.value)} /></label><div className="dialog-actions"><button type="button" className="ghost" onClick={() => setShowNewClientForm(false)}>Cancelar</button><button disabled={addingClient || !clientName.trim()}>{addingClient ? "Agregandoâ€¦" : "Crear y agregar"}</button></div></form>}
            {pending.length > 0 && <div className="bulk-pending"><h4>Clientes en esta lista ({pending.length})</h4>{pending.map((item) => <div key={item.clientId}><span>{item.name}</span><label>Cantidad<input aria-label={`Cantidad para ${item.name}`} type="number" min="0" step="1" value={item.quantity} onChange={(event) => setPending((current) => current.map((row) => row.clientId === item.clientId ? { ...row, quantity: Number(event.target.value) } : row))} /></label><button type="button" className="ghost" onClick={() => setPending((current) => current.filter((row) => row.clientId !== item.clientId))}>Quitar</button></div>)}</div>}
            <div className="dialog-actions"><button type="button" className="ghost" onClick={() => setStep(1)} disabled={saving}>Volver</button><button type="button" onClick={() => void handleSave()} disabled={!pending.length || saving}>{saving ? "Guardando pedidosâ€¦" : `Agregar a ${pending.length} pedidos`}</button></div>
          </section>}
        </div>}
        {error && <p className="table-message error" role="alert">{error}</p>}
      </div>
    
  );
}



