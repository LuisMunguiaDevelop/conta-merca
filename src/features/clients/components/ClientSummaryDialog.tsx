import { FormEvent, useEffect, useRef, useState } from "react";
import type { Client } from "../types";
import { ClientFavorSources } from "../../favor/components/ClientFavorSources";
import { AppIcon } from "../../../shared/components/AppIcon";

type ClientSummaryDialogProps = {
  client: Client | null;
  submitting: boolean;
  error: string | null;
  onClose: () => void;
  onEdit: () => void;
  /** Resolves to true when the balance was saved. */
  onSubmit: (amount: number, description: string) => Promise<boolean>;
  onBalanceChange: (clientId: string, balance: number) => void;
};

function formatFavorBalance(value: number) {
  return value.toLocaleString("es-MX", {
    style: "currency",
    currency: "MXN",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

export function ClientSummaryDialog({
  client,
  submitting,
  error,
  onClose,
  onEdit,
  onSubmit,
  onBalanceChange,
}: ClientSummaryDialogProps) {
  const amountInputRef = useRef<HTMLInputElement>(null);
  const [amount, setAmount] = useState("");
  const [description, setDescription] = useState("");

  useEffect(() => {
    if (!client) return;
    setAmount("");
    setDescription("");
    window.requestAnimationFrame(() => amountInputRef.current?.focus());
  }, [client?.id]);

  useEffect(() => {
    if (!client) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !submitting) onClose();
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [client, submitting, onClose]);

  if (!client) return null;

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    const value = Number(amount);
    if (!Number.isFinite(value) || value <= 0 || !description.trim()) return;
    if (!(await onSubmit(value, description.trim()))) return;
    setAmount("");
    setDescription("");
  }

  const isSettingBalance = client.favor_balance === 0;

  return (
    <div
      className="dialog-backdrop"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !submitting) onClose();
      }}
    >
      <section
        className="dialog client-dialog client-summary-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="client-summary-title"
      >
        <div className="dialog-header client-dialog-header">
          <div>
            <p className="eyebrow">Resumen del cliente</p>
            <h2 id="client-summary-title">{client.name}</h2>
            <p className="client-summary-phone">{client.phone || "Sin telefono registrado"}</p>
          </div>
          <button
            type="button"
            className="dialog-close client-dialog-close"
            aria-label="Cerrar"
            onClick={onClose}
            disabled={submitting}
          >
            <AppIcon name="close" />
          </button>
        </div>

        <div className="client-summary-content">
          <dl className="client-summary-details">
            <div>
              <dt>Nombre</dt>
              <dd>{client.name}</dd>
            </div>
            <div>
              <dt>Teléfono</dt>
              <dd>{client.phone || "—"}</dd>
            </div>
            <div>
              <dt>Saldo a favor</dt>
              <dd
                className={
                  client.favor_balance > 0 ? "favor-balance-positive" : undefined
                }
              >
                {formatFavorBalance(client.favor_balance)}
              </dd>
            </div>
          </dl>

          <div className="dialog-actions">
            <button type="button" className="ghost client-edit-button" onClick={onEdit}>
              <AppIcon name="edit" />
              Editar cliente
            </button>
          </div>

          <ClientFavorSources
            key={client.id}
            clientId={client.id}
            balance={client.favor_balance}
            disabled={submitting}
            onBalanceChange={onBalanceChange}
          />

          <form
            className="dialog-form client-balance-form"
            onSubmit={handleSubmit}
          >
            <label>
              {isSettingBalance
                ? "Establecer saldo a favor (MXN)"
                : "Agregar al saldo a favor (MXN)"}
              <input
                ref={amountInputRef}
                type="number"
                min="0.01"
                step="0.01"
                value={amount}
                onChange={(event) => setAmount(event.target.value)}
                placeholder="0.00"
                required
                disabled={submitting}
              />
            </label>
            <label>
              Comentario
              <input
                type="text"
                value={description}
                onChange={(event) => setDescription(event.target.value)}
                placeholder="Ej. Saldo de Excel, noviembre"
                required
                disabled={submitting}
              />
            </label>

            {error && (
              <p className="error" role="alert">
                {error}
              </p>
            )}

            <div className="dialog-actions">
              <button
                type="button"
                className="ghost"
                onClick={onClose}
                disabled={submitting}
              >
                Cerrar
              </button>
              <button
                type="submit"
                disabled={
                  submitting ||
                  !amount ||
                  !description.trim() ||
                  !Number.isFinite(Number(amount)) ||
                  Number(amount) <= 0
                }
              >
                {submitting
                  ? "Guardando…"
                  : isSettingBalance
                    ? "Establecer saldo"
                    : "Agregar saldo"}
              </button>
            </div>
          </form>
        </div>
      </section>
    </div>
  );
}
