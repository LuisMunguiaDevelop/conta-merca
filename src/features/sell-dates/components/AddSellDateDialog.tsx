import { FormEvent, useEffect, useRef, useState } from "react";

type AddSellDateDialogProps = {
  open: boolean;
  submitting: boolean;
  error: string | null;
  onClose: () => void;
  onSubmit: (date: string, changeValue: number) => Promise<void>;
};

function todayAsInputValue() {
  const today = new Date();
  const year = today.getFullYear();
  const month = String(today.getMonth() + 1).padStart(2, "0");
  const day = String(today.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function AddSellDateDialog({
  open,
  submitting,
  error,
  onClose,
  onSubmit,
}: AddSellDateDialogProps) {
  const dateInputRef = useRef<HTMLInputElement>(null);
  const [date, setDate] = useState(todayAsInputValue);
  const [changeValue, setChangeValue] = useState("");

  useEffect(() => {
    if (!open) return;
    setDate(todayAsInputValue());
    setChangeValue("");
    window.requestAnimationFrame(() => dateInputRef.current?.focus());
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
    await onSubmit(date, Number(changeValue));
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
        className="dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="add-sell-date-title"
      >
        <div className="dialog-header">
          <div>
            <p className="eyebrow">Nueva fecha de venta</p>
            <h2 id="add-sell-date-title">Registrar nueva fecha</h2>
          </div>
          <button
            type="button"
            className="dialog-close"
            aria-label="Close"
            onClick={onClose}
            disabled={submitting}
          >
            x
          </button>
        </div>

        <form className="dialog-form" onSubmit={handleSubmit}>
          <label>
            Fecha
            <input
              ref={dateInputRef}
              type="date"
              value={date}
              onChange={(event) => setDate(event.target.value)}
              required
              disabled={submitting}
            />
          </label>

          <label>
            Tipo de cambio (MXN por USD)
            <input
              type="number"
              value={changeValue}
              onChange={(event) => setChangeValue(event.target.value)}
              min="0.0001"
              step="0.0001"
              placeholder="18.00"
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
            <button type="submit" disabled={submitting || !date || !changeValue}>
              {submitting ? "Registrando…" : "Registrar fecha"}
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}
