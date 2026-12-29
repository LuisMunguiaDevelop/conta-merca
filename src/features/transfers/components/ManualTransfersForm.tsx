import type { ClipboardEventHandler, FormEventHandler } from "react";
import type { ManualTransferRow } from "../utils/transferImport";

type ManualTransfersFormProps = {
  rows: ManualTransferRow[];
  saving: boolean;
  onSubmit: FormEventHandler<HTMLFormElement>;
  onPaste: ClipboardEventHandler<HTMLDivElement>;
  onUpdateRow: (rowId: string, field: Exclude<keyof ManualTransferRow, "id">, value: string) => void;
  onRemoveRow: (rowId: string) => void;
};

export function ManualTransfersForm({
  rows,
  saving,
  onSubmit,
  onPaste,
  onUpdateRow,
  onRemoveRow,
}: ManualTransfersFormProps) {
  return (
    <form className="transfer-manual-form" onSubmit={onSubmit}>
      <p>Captura cada transferencia en las columnas correspondientes del estado de cuenta. SALDO se ignora al guardar.</p>
      <div className="transfer-manual-grid-wrap">
        <div className="transfer-manual-grid" role="table" aria-label="Transferencias manuales" onPaste={onPaste}>
          <div className="transfer-manual-grid-row transfer-manual-grid-header" role="row">
            <span role="columnheader">FECHA</span>
            <span role="columnheader">DESCRIPCION</span>
            <span role="columnheader">ABONO</span>
            <span role="columnheader">CARGO</span>
            <span role="columnheader">SALDO</span>
            <span aria-hidden="true" />
          </div>
          {rows.map((row, index) => (
            <div className="transfer-manual-grid-row" role="row" key={row.id}>
              <label role="cell">
                <span className="visually-hidden">FECHA, fila {index + 1}</span>
                <input
                  type="text"
                  data-manual-row={index}
                  data-manual-column={0}
                  placeholder="DD/MM/AAAA"
                  value={row.date}
                  onChange={(event) => onUpdateRow(row.id, "date", event.target.value)}
                  disabled={saving}
                />
              </label>
              <label role="cell">
                <span className="visually-hidden">DESCRIPCION, fila {index + 1}</span>
                <input
                  type="text"
                  data-manual-row={index}
                  data-manual-column={1}
                  value={row.description}
                  onChange={(event) => onUpdateRow(row.id, "description", event.target.value)}
                  disabled={saving}
                />
              </label>
              <label role="cell">
                <span className="visually-hidden">ABONO, fila {index + 1}</span>
                <input
                  type="text"
                  data-manual-row={index}
                  data-manual-column={2}
                  inputMode="decimal"
                  value={row.amount}
                  onChange={(event) => onUpdateRow(row.id, "amount", event.target.value)}
                  disabled={saving}
                />
              </label>
              <label role="cell">
                <span className="visually-hidden">CARGO, fila {index + 1}</span>
                <input
                  type="text"
                  data-manual-row={index}
                  data-manual-column={3}
                  inputMode="decimal"
                  value={row.charge}
                  onChange={(event) => onUpdateRow(row.id, "charge", event.target.value)}
                  disabled={saving}
                />
              </label>
              <label role="cell">
                <span className="visually-hidden">SALDO, fila {index + 1}</span>
                <input
                  type="text"
                  data-manual-row={index}
                  data-manual-column={4}
                  inputMode="decimal"
                  value={row.balance}
                  onChange={(event) => onUpdateRow(row.id, "balance", event.target.value)}
                  disabled={saving}
                />
              </label>
              <span className="transfer-manual-row-action" role="cell">
                <button
                  type="button"
                  className="ghost"
                  aria-label={`Quitar fila ${index + 1}`}
                  onClick={() => onRemoveRow(row.id)}
                  disabled={saving || rows.length <= 1}
                >
                  Quitar
                </button>
              </span>
            </div>
          ))}
        </div>
      </div>
      <div className="transfer-manual-actions">
        <button
          type="submit"
          disabled={saving || !rows.some((row) => row.date.trim())}
        >
          {saving ? "Guardando transferencias…" : "Cargar transferencias"}
        </button>
      </div>
    </form>
  );
}
