import { useEffect, useMemo, useState } from "react";
import { AppShell } from "../../../shared/layout/AppShell";
import {
  createClient,
  getClients,
  updateClient,
} from "../api/clientsApi";
import { AddClientDialog } from "../components/AddClientDialog";
import { EditClientDialog } from "../components/EditClientDialog";
import { ClientSummaryDialog } from "../components/ClientSummaryDialog";
import { AppIcon } from "../../../shared/components/AppIcon";
import { addManualFavorCredit } from "../../favor/api/favorApi";
import type { Client, NewClient } from "../types";

export function ClientsPage() {
  const [clients, setClients] = useState<Client[]>([]);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editDialogOpen, setEditDialogOpen] = useState(false);
  const [selectedClientId, setSelectedClientId] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [editSubmitting, setEditSubmitting] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);
  const [balanceSubmitting, setBalanceSubmitting] = useState(false);
  const [balanceError, setBalanceError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;

    async function loadClients() {
      try {
        const data = await getClients();
        if (active) setClients(data);
      } catch (error) {
        if (active) {
          setLoadError(
            error instanceof Error ? error.message : "No se pudieron cargar los clientes.",
          );
        }
      } finally {
        if (active) setLoading(false);
      }
    }

    void loadClients();
    return () => {
      active = false;
    };
  }, []);

  const filteredClients = useMemo(() => {
    const query = search.trim().toLocaleLowerCase();
    if (!query) return clients;
    return clients.filter((client) =>
      client.name.toLocaleLowerCase().includes(query),
    );
  }, [clients, search]);

  async function handleAddClient(client: NewClient) {
    setSubmitting(true);
    setSubmitError(null);

    try {
      const created = await createClient(client);
      setClients((current) =>
        [...current, created].sort((a, b) => a.name.localeCompare(b.name)),
      );
      setDialogOpen(false);
    } catch (error) {
      setSubmitError(
        error instanceof Error ? error.message : "No se pudo agregar el cliente.",
      );
    } finally {
      setSubmitting(false);
    }
  }

  async function handleEditClient(client: NewClient) {
    if (!selectedClient) return;
    setEditSubmitting(true);
    setEditError(null);
    try {
      const updated = await updateClient(selectedClient.id, client);
      setClients((current) =>
        current
          .map((item) => (item.id === updated.id ? updated : item))
          .sort((a, b) => a.name.localeCompare(b.name)),
      );
      setEditDialogOpen(false);
    } catch (error) {
      setEditError(error instanceof Error ? error.message : "No se pudo actualizar el cliente.");
    } finally {
      setEditSubmitting(false);
    }
  }

  const selectedClient =
    clients.find((client) => client.id === selectedClientId) ?? null;

  function setClientBalance(clientId: string, balance: number) {
    setClients((current) =>
      current.map((client) => (client.id === clientId ? { ...client, favor_balance: balance } : client)),
    );
  }

  async function handleAddFavorBalance(amount: number, description: string) {
    if (!selectedClient) return false;

    setBalanceSubmitting(true);
    setBalanceError(null);
    try {
      const { clientBalance } = await addManualFavorCredit(selectedClient.id, amount, description);
      setClientBalance(selectedClient.id, clientBalance);
      return true;
    } catch (error) {
      setBalanceError(
        error instanceof Error
          ? error.message
          : "No se pudo actualizar el saldo a favor.",
      );
      return false;
    } finally {
      setBalanceSubmitting(false);
    }
  }

  return (
    <AppShell title="Clientes" hideHeader contentClassName="clients-page-content">
      <div className="content-card clients-page-card">
        <div className="content-card-header clients-page-header">
          <div>
            <p className="eyebrow">Administración de clientes</p>
            <h2>Clientes</h2>
          </div>
          <button type="button" className="clients-add-button" onClick={() => setDialogOpen(true)}>
            <AppIcon name="person-add" />
            Agregar cliente
          </button>
        </div>

        <div className="clients-toolbar clients-example-toolbar">
          <div className="clients-search" role="search">
            <AppIcon name="search" />
            <input
              aria-label="Buscar por nombre"
              type="search"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Buscar clientes"
            />
          </div>
          <span className="client-count client-count-badge">
            {filteredClients.length} {filteredClients.length === 1 ? "cliente" : "clientes"}
          </span>
        </div>

        {loading ? (
          <p className="table-message" role="status">Cargando clientes…</p>
        ) : loadError ? (
          <p className="table-message error" role="alert">{loadError}</p>
        ) : filteredClients.length === 0 ? (
          <div className="empty-table clients-empty-state">
            <span className="clients-empty-icon"><AppIcon name="person-search" /></span>
            <p>{search ? "No se encontraron clientes" : "Aún no hay clientes"}</p>
            <span className="clients-empty-description">
              {search
                ? "Prueba con otro nombre."
                : "Agrega tu primer cliente para comenzar a administrar las cuentas."}
            </span>
          </div>
        ) : (
          <div className="clients-table" role="table" aria-label="Clientes">
            <div className="clients-table-row table-head" role="row">
              <span role="columnheader">Nombre</span>
              <span role="columnheader">Teléfono</span>
            </div>
            {filteredClients.map((client) => (
              <div
                className="clients-table-row client-selectable-row"
                role="button"
                tabIndex={0}
                key={client.id}
                aria-label={`Abrir el resumen de ${client.name}`}
                aria-haspopup="dialog"
                onClick={() => {
                  setSelectedClientId(client.id);
                  setBalanceError(null);
                }}
                onKeyDown={(event) => {
                  if (event.key === "Enter" || event.key === " ") {
                    event.preventDefault();
                    setSelectedClientId(client.id);
                    setBalanceError(null);
                  }
                }}
              >
                <span role="cell" className="client-name">
                  <span className="client-avatar" aria-hidden="true">
                    {client.name.trim().split(/\s+/).slice(0, 2).map((part) => part[0]).join("").toLocaleUpperCase() || "?"}
                  </span>
                  <span className="client-name-text">{client.name}</span>
                </span>
                <span role="cell" className="client-phone">{client.phone}</span>
                <span role="cell" className="client-row-action" aria-hidden="true">
                  <AppIcon name="chevron-right" />
                </span>
              </div>
            ))}
          </div>
        )}
      </div>

      <AddClientDialog
        open={dialogOpen}
        submitting={submitting}
        error={submitError}
        onClose={() => {
          if (submitting) return;
          setDialogOpen(false);
          setSubmitError(null);
        }}
        onSubmit={handleAddClient}
      />
      <ClientSummaryDialog
        client={editDialogOpen ? null : selectedClient}
        submitting={balanceSubmitting}
        error={balanceError}
        onClose={() => {
          if (balanceSubmitting) return;
          setSelectedClientId(null);
          setBalanceError(null);
        }}
        onEdit={() => {
          setEditError(null);
          setEditDialogOpen(true);
        }}
        onSubmit={handleAddFavorBalance}
        onBalanceChange={setClientBalance}
      />
      <EditClientDialog
        client={editDialogOpen ? selectedClient : null}
        submitting={editSubmitting}
        error={editError}
        onClose={() => {
          if (editSubmitting) return;
          setEditDialogOpen(false);
          setEditError(null);
        }}
        onSubmit={handleEditClient}
      />
    </AppShell>
  );
}
