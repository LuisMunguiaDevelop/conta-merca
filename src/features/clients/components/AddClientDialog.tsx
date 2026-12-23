import { FormEvent, useEffect, useRef, useState } from "react";
import type { NewClient } from "../types";
import { AppIcon } from "../../../shared/components/AppIcon";

type AddClientDialogProps = {
  open: boolean;
  submitting: boolean;
  error: string | null;
  onClose: () => void;
  onSubmit: (client: NewClient) => Promise<void>;
};

export function AddClientDialog({
  open,
  submitting,
  error,
  onClose,
  onSubmit,
}: AddClientDialogProps) {
  const nameInputRef = useRef<HTMLInputElement>(null);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");

  useEffect(() => {
    if (!open) return;
    setName("");
    setPhone("");
    window.requestAnimationFrame(() => nameInputRef.current?.focus());
  }, [open]);

  useEffect(() => {
    if (!open) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !submitting) onClose();
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [open, submitting, onClose]);

  if (!open) return null;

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
      <section
        className="dialog client-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="add-client-title"
      >
        <div className="dialog-header client-dialog-header">
          <div>
            <p className="eyebrow">Nuevo cliente</p>
            <h2 id="add-client-title">Agregar cliente</h2>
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

        <form className="dialog-form client-form" onSubmit={handleSubmit}>
          <label>
            Nombre
            <input
              ref={nameInputRef}
              type="text"
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder="Nombre del cliente"
              required
              disabled={submitting}
            />
          </label>

          <label>
            Teléfono
            <input
              type="tel"
              value={phone}
              onChange={(event) => setPhone(event.target.value)}
              placeholder="Número de teléfono"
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
              Cancelar
            </button>
            <button type="submit" disabled={submitting || !name.trim() || !phone.trim()}>
              {submitting ? "Agregando…" : "Agregar cliente"}
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}
