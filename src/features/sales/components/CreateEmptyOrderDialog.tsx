import { useEffect, useMemo, useState, type FormEvent } from "react";
import { createClient, getClients } from "../../clients/api/clientsApi";
import type { Client } from "../../clients/types";

type Props = {
  open: boolean;
  submitting: boolean;
  error: string | null;
  onClose: () => void;
  onSubmit: (clientId: string) => Promise<void>;
};

export function CreateEmptyOrderDialog({ open, submitting, error, onClose, onSubmit }: Props) {
  const [clients, setClients] = useState<Client[]>([]);
  const [query, setQuery] = useState("");
  const [appliedQuery, setAppliedQuery] = useState("");
  const [selected, setSelected] = useState<Client | null>(null);
  const [newClient, setNewClient] = useState(false);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [loading, setLoading] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setSelected(null);
    setQuery("");
    setAppliedQuery("");
    setNewClient(false);
    setLocalError(null);
    setLoading(true);
    getClients().then(setClients).catch((loadError: unknown) => {
      setLocalError(loadError instanceof Error ? loadError.message : "No se pudieron cargar los clientes.");
    }).finally(() => setLoading(false));
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (event: KeyboardEvent) => { if (event.key === "Escape" && !submitting) onClose(); };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [open, submitting, onClose]);

  const matches = useMemo(() => clients.filter((client) =>
    client.name.toLocaleLowerCase().includes(appliedQuery.trim().toLocaleLowerCase()),
  ), [clients, appliedQuery]);

  async function handleNewClient(event: FormEvent) {
    event.preventDefault();
    setLoading(true);
    setLocalError(null);
    try {
      const created = await createClient({ name: name.trim(), phone: phone.trim() });
      setClients((current) => [...current, created]);
      setSelected(created);
      setNewClient(false);
    } catch (createError) {
      setLocalError(createError instanceof Error ? createError.message : "No se pudo agregar el cliente.");
    } finally { setLoading(false); }
  }

  if (!open) return null;
  return <div className="dialog-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget && !submitting) onClose(); }}>
    <section className="dialog" role="dialog" aria-modal="true" aria-labelledby="empty-order-title">
      <div className="dialog-header"><div><p className="eyebrow">Pedido sin productos</p><h2 id="empty-order-title">Crear pedido</h2></div><button type="button" className="dialog-close" onClick={onClose} disabled={submitting} aria-label="Cerrar">×</button></div>
      <div className="dialog-form">
        {selected ? <p className="banner">Cliente seleccionado: <strong>{selected.name}</strong></p> : <>
          <label>Buscar cliente <input type="search" value={query} placeholder="Escribe un nombre y presiona Enter" onChange={(event) => setQuery(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); setAppliedQuery(query); } }} disabled={loading} /></label>
          {loading && <p className="table-message" role="status">Cargando clientes…</p>}
          {appliedQuery && <div className="bulk-results">{matches.map((client) => <button type="button" className="bulk-result" key={client.id} onClick={() => setSelected(client)}><span>{client.name}</span><span>Seleccionar</span></button>)}{!matches.length && <p>No se encontraron clientes.</p>}</div>}
          <button type="button" className="ghost" onClick={() => { setNewClient(true); setLocalError(null); }}>Agregar cliente nuevo</button>
          {newClient && <form className="bulk-new-client" onSubmit={(event) => void handleNewClient(event)}><label>Nombre<input value={name} onChange={(event) => setName(event.target.value)} required /></label><label>Teléfono<input value={phone} onChange={(event) => setPhone(event.target.value)} /></label><button disabled={loading || !name.trim()}>{loading ? "Agregando…" : "Crear cliente"}</button></form>}
        </>}
        {(localError || error) && <p className="error" role="alert">{localError ?? error}</p>}
        <div className="dialog-actions"><button type="button" className="ghost" onClick={selected ? () => setSelected(null) : onClose} disabled={submitting}>{selected ? "Cambiar cliente" : "Cancelar"}</button><button type="button" onClick={() => selected && void onSubmit(selected.id)} disabled={!selected || submitting}>{submitting ? "Creando…" : "Crear pedido"}</button></div>
      </div>
    </section>
  </div>;
}
