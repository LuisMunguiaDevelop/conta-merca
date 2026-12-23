import { FormEvent, useEffect, useRef, useState } from "react";
import type { Client, NewClient } from "../types";
import { AppIcon } from "../../../shared/components/AppIcon";

type EditClientDialogProps = {
  client: Client | null;
  submitting: boolean;
  error: string | null;
  onClose: () => void;
  onSubmit: (client: NewClient) => Promise<void>;
};

export function EditClientDialog({
  client,
  submitting,
  error,
  onClose,
  onSubmit,
}: EditClientDialogProps) {
  const nameInputRef = useRef<HTMLInputElement>(null);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");

  useEffect(() => {
    if (!client) return;
    setName(client.name);
    setPhone(client.phone);
    window.requestAnimationFrame(() => nameInputRef.current?.focus());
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
    await onSubmit({ name: name.trim(), phone: phone.trim() });
  }

  return (
    <div
      className="dialog-backdrop"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !submitting) onClose();
      }}
    >
      <section className="dialog client-dialog" role="dialog" aria-modal="true" aria-labelledby="edit-client-title">
        <div className="dialog-header client-dialog-header">
          <div>
            <p className="eyebrow">Información del cliente</p>
            <h2 id="edit-client-title">Editar cliente</h2>
          </div>
          <button type="button" className="dialog-close client-dialog-close" aria-label="Cerrar" onClick={onClose} disabled={submitting}>
            <AppIcon name="close" />
          </button>
        </div>

        <form className="dialog-form client-form" onSubmit={handleSubmit}>
          <label>
            Nombre
            <input ref={nameInputRef} type="text" value={name} onChange={(event) => setName(event.target.value)} required disabled={submitting} />
          </label>
          <label>
            Teléfono
            <input type="tel" value={phone} onChange={(event) => setPhone(event.target.value)} disabled={submitting} />
          </label>
          {error && <p className="error" role="alert">{error}</p>}
          <div className="dialog-actions">
            <button type="button" className="ghost" onClick={onClose} disabled={submitting}>Cancelar</button>
            <button type="submit" disabled={submitting || !name.trim()}>
              {submitting ? "Guardando…" : "Guardar cambios"}
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}
