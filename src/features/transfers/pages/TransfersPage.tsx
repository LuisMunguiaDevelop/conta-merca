import {
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type ClipboardEvent,
  type FormEvent,
} from "react";
import { WebviewWindow } from "@tauri-apps/api/webviewWindow";
import { AppShell } from "../../../shared/layout/AppShell";
import { formatDate } from "../../../shared/utils/formatDate";
import {
  confirmTransferWithPayment,
  createTransfers,
  deleteTransfer,
  getMatchingPayments,
  getTransfers,
  type MatchingPayment,
} from "../api/transfersApi";
import { ManualTransfersForm } from "../components/ManualTransfersForm";
import { MatchingPaymentsPanel } from "../components/MatchingPaymentsPanel";
import type { ManualTransferRow, RawCell } from "../utils/transferImport";
import {
  createManualTransferRow,
  normalizeTransferHeader,
  parseTransferFile,
  rowsToTransfers,
} from "../utils/transferImport";
import { formatTransferAmount } from "../utils/formatTransferAmount";
import type { NewTransfer, Transfer } from "../types";
import { getBankAccounts } from "../../configuration/api/bankAccountsApi";
import type { BankAccount } from "../../configuration/types";

function getErrorMessage(error: unknown, fallback: string) {
  return error instanceof Error ? error.message : fallback;
}

export function TransfersPage() {
  const [transfers, setTransfers] = useState<Transfer[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [importError, setImportError] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [manualOpen, setManualOpen] = useState(false);
  const [manualRows, setManualRows] = useState<ManualTransferRow[]>(() => [
    createManualTransferRow(),
  ]);
  const [fileName, setFileName] = useState("");
  const [selectedTransfer, setSelectedTransfer] = useState<Transfer | null>(null);
  const [matchingPayments, setMatchingPayments] = useState<MatchingPayment[]>([]);
  const [paymentsLoading, setPaymentsLoading] = useState(false);
  const [paymentsError, setPaymentsError] = useState<string | null>(null);
  const [selectedPaymentId, setSelectedPaymentId] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [deletingTransferId, setDeletingTransferId] = useState<string | null>(null);
  const [transferToDelete, setTransferToDelete] = useState<Transfer | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [bankAccounts, setBankAccounts] = useState<BankAccount[]>([]);
  const [selectedBankAccountId, setSelectedBankAccountId] = useState("");
  const [bankAccountsLoading, setBankAccountsLoading] = useState(true);
  const [bankAccountsError, setBankAccountsError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  function updateManualRow(
    rowId: string,
    field: Exclude<keyof ManualTransferRow, "id">,
    value: string,
  ) {
    setManualRows((current) => {
      const rowIndex = current.findIndex((row) => row.id === rowId);
      if (rowIndex < 0) return current;
      const next = current.map((row) => row.id === rowId ? { ...row, [field]: value } : row);
      if (rowIndex === current.length - 1 && value.trim()) {
        next.push(createManualTransferRow());
      }
      return next;
    });
  }

  useEffect(() => {
    let active = true;
    async function loadBankAccounts() {
      try {
        const accounts = await getBankAccounts();
        if (!active) return;
        setBankAccounts(accounts);
        if (!selectedBankAccountId) {
          const savedId = window.localStorage.getItem("conta-merca.default-bank-account");
          const savedAccount = accounts.find((account) => account.id === savedId);
          setSelectedBankAccountId((savedAccount ?? accounts[0])?.id ?? "");
        }
      } catch (error) {
        if (active) setBankAccountsError(getErrorMessage(error, "No se pudieron cargar las cuentas bancarias."));
      } finally {
        if (active) setBankAccountsLoading(false);
      }
    }
    void loadBankAccounts();
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!selectedBankAccountId) {
      setTransfers([]);
      setLoading(false);
      return;
    }
    let active = true;
    async function load() {
      setLoading(true);
      setLoadError(null);
      try {
        const data = await getTransfers(selectedBankAccountId);
        if (active) setTransfers(data);
      } catch (error) {
        if (active) setLoadError(getErrorMessage(error, "No se pudieron cargar las transferencias."));
      } finally {
        if (active) setLoading(false);
      }
    }
    void load();
    return () => {
      active = false;
    };
  }, [selectedBankAccountId]);

  useEffect(() => {
    let active = true;
    if (!selectedTransfer) {
      setMatchingPayments([]);
      setSelectedPaymentId(null);
      return;
    }
    setPaymentsLoading(true);
    setPaymentsError(null);
    setSelectedPaymentId(null);
    getMatchingPayments(selectedTransfer.amount)
      .then((payments) => { if (active) setMatchingPayments(payments); })
      .catch((error: unknown) => { if (active) setPaymentsError(getErrorMessage(error, "No se pudieron cargar los pagos coincidentes.")); })
      .finally(() => { if (active) setPaymentsLoading(false); });
    return () => { active = false; };
  }, [selectedTransfer]);

  async function handleConfirmSelectedPayment() {
    if (!selectedTransfer || !selectedPaymentId) return;
    const payment = matchingPayments.find((candidate) => candidate.id === selectedPaymentId);
    if (!payment?.orderId) {
      setPaymentsError("Este pago no está vinculado a un pedido, por lo que no se puede abrir su resumen.");
      return;
    }
    setConfirming(true);
    setPaymentsError(null);
    try {
      await confirmTransferWithPayment(selectedTransfer.id, payment.id);
      setTransfers((current) => current.filter((transfer) => transfer.id !== selectedTransfer.id));
      setSelectedTransfer(null);
      try {
        const resumeUrl = `#/order-resume?orderId=${encodeURIComponent(payment.orderId)}`;
        const isTauri = "__TAURI_INTERNALS__" in window || "__TAURI__" in window;
        if (!isTauri) {
          const resumeWindow = window.open(resumeUrl, "_blank", "noopener,noreferrer");
          if (!resumeWindow) {
            setMessage("Pago confirmado. El navegador bloqueó la ventana emergente; permite las ventanas emergentes para abrir el resumen del pedido.");
          }
        } else {
        const label = `order-resume-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
        const resumeWindow = new WebviewWindow(label, {
          title: "Resumen del pedido",
          url: `index.html${resumeUrl}`,
          width: 900,
          height: 900,
          minWidth: 480,
          minHeight: 560,
          center: true,
        });
        await new Promise<void>((resolve, reject) => {
          resumeWindow.once("tauri://created", () => resolve());
          resumeWindow.once("tauri://error", (event) => reject(new Error(String(event.payload))));
        });
        }
      } catch (error) {
        setMessage(`Pago confirmado. ${getErrorMessage(error, "No se pudo abrir la ventana del resumen del pedido.")}`);
      }
    } catch (error) {
      setPaymentsError(getErrorMessage(error, "No se pudo confirmar este pago."));
    } finally {
      setConfirming(false);
    }
  }

  async function handleDeleteTransfer() {
    if (!transferToDelete) return;
    const transfer = transferToDelete;
    setDeletingTransferId(transfer.id);
    setDeleteError(null);
    setMessage(null);
    try {
      await deleteTransfer(transfer.id);
      setTransfers((current) => current.filter((item) => item.id !== transfer.id));
      if (selectedTransfer?.id === transfer.id) setSelectedTransfer(null);
      setTransferToDelete(null);
      setMessage("Transferencia eliminada.");
    } catch (error) {
      setDeleteError(getErrorMessage(error, "No se pudo eliminar esta transferencia."));
    } finally {
      setDeletingTransferId(null);
    }
  }

  async function saveRows(rows: NewTransfer[], sourceName: string) {
    if (!selectedBankAccountId) {
      setImportError("Selecciona una cuenta bancaria antes de cargar transferencias.");
      return;
    }
    setSaving(true);
    setImportError(null);
    setMessage(null);
    try {
      const inserted = await createTransfers(rows.map((row) => ({ ...row, bankAccountId: selectedBankAccountId })), selectedBankAccountId);
      setTransfers((current) =>
        [...inserted, ...current].sort((first, second) =>
          second.date.localeCompare(first.date),
        ),
      );
      setMessage(`${inserted.length} ${inserted.length === 1 ? "transferencia cargada" : "transferencias cargadas"} desde ${sourceName}.`);
      setManualRows([createManualTransferRow()]);
      setManualOpen(false);
      setFileName("");
    } catch (error) {
      setImportError(getErrorMessage(error, "No se pudieron guardar las transferencias."));
    } finally {
      setSaving(false);
    }
  }

  async function handleFileChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    setFileName(file.name);
    setSaving(true);
    setImportError(null);
    setMessage(null);
    try {
      const rows = await parseTransferFile(file);
      await saveRows(rows, file.name);
    } catch (error) {
      setImportError(getErrorMessage(error, "No se pudo leer este archivo de transferencias."));
      setSaving(false);
    }
  }

  async function handleManualSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setImportError(null);
    try {
      const pastedRows: RawCell[][] = [
        ["FECHA", "DESCRIPCION", "ABONO", "CARGO", "SALDO"],
        ...manualRows.map((row) => [
          row.date,
          row.description,
          row.amount,
          row.charge,
          row.balance,
        ]),
      ];
      const rows = rowsToTransfers(pastedRows);
      await saveRows(rows, "la carga manual");
    } catch (error) {
      setImportError(getErrorMessage(error, "No se pudieron leer las filas capturadas."));
    }
  }

  function handleManualGridPaste(event: ClipboardEvent<HTMLDivElement>) {
    const text = event.clipboardData.getData("text/plain");
    if (!text.includes("\t") && !text.includes("\n")) return;
    event.preventDefault();

    const pastedRows = text
      .replace(/\r/g, "")
      .split("\n")
      .filter((line, index, lines) => line !== "" || index < lines.length - 1)
      .map((line) => line.split("\t"));
    if (pastedRows.length === 0) return;

    const requiredHeaders = ["FECHA", "DESCRIPCION", "ABONO", "CARGO"];
    const firstHeaders = pastedRows[0].map(normalizeTransferHeader);
    let rowsToPaste = pastedRows;
    const hasHeaderRow = requiredHeaders.every((header) => firstHeaders.includes(header));
    if (hasHeaderRow) {
      const indexes = {
        date: firstHeaders.indexOf("FECHA"),
        description: firstHeaders.indexOf("DESCRIPCION"),
        amount: firstHeaders.indexOf("ABONO"),
        charge: firstHeaders.indexOf("CARGO"),
        balance: firstHeaders.indexOf("SALDO"),
      };
      rowsToPaste = pastedRows.slice(1).map((row) => [
        row[indexes.date] ?? "",
        row[indexes.description] ?? "",
        row[indexes.amount] ?? "",
        row[indexes.charge] ?? "",
        indexes.balance < 0 ? "" : row[indexes.balance] ?? "",
      ]);
    }

    const target = (event.target as HTMLElement).closest<HTMLInputElement>(
      "input[data-manual-row][data-manual-column]",
    );
    const startingRow = Number(target?.dataset.manualRow ?? 0);
    const startingColumn = hasHeaderRow
      ? 0
      : Number(target?.dataset.manualColumn ?? 0);
    setManualRows((current) => {
      const next = [...current];
      const ensureRow = (index: number) => {
        while (next.length <= index) next.push(createManualTransferRow());
      };

      rowsToPaste.forEach((cells, rowOffset) => {
        const rowIndex = startingRow + rowOffset;
        ensureRow(rowIndex);
        const row = { ...next[rowIndex] };
        cells.forEach((cell, columnOffset) => {
          const columnIndex = startingColumn + columnOffset;
          const value = cell.trim();
          if (columnIndex === 0) row.date = value;
          if (columnIndex === 1) row.description = value;
          if (columnIndex === 2) row.amount = value;
          if (columnIndex === 3) row.charge = value;
          if (columnIndex === 4) row.balance = value;
        });
        next[rowIndex] = row;
      });
      const lastRow = next[next.length - 1];
      if (lastRow && [lastRow.date, lastRow.description, lastRow.amount, lastRow.charge, lastRow.balance].some((value) => value.trim())) {
        next.push(createManualTransferRow());
      }
      return next;
    });
    setImportError(null);
    setMessage(`${rowsToPaste.length} ${rowsToPaste.length === 1 ? "fila pegada" : "filas pegadas"} en la tabla manual.`);
  }

  return (
    <AppShell title="Confirmar pagos">
      <div className="content-card">
        <div className="content-card-header">
          <div className="transfer-account-selector">
            <label htmlFor="transfer-bank-account">
              <span className="eyebrow">Cuenta bancaria</span>
              <select
                id="transfer-bank-account"
                value={selectedBankAccountId}
                onChange={(event) => {
                  const accountId = event.target.value;
                  setSelectedBankAccountId(accountId);
                  setSelectedTransfer(null);
                  setImportError(null);
                  setMessage(null);
                  if (accountId) window.localStorage.setItem("conta-merca.default-bank-account", accountId);
                }}
                disabled={bankAccountsLoading || bankAccounts.length === 0}
              >
                {bankAccounts.length === 0 && <option value="">Sin cuentas bancarias</option>}
                {bankAccounts.map((account) => (
                  <option key={account.id} value={account.id}>
                    {account.name} - {account.bank_account}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <div className="transfer-load-actions">
            <input
              ref={fileInputRef}
              className="visually-hidden"
              type="file"
              accept=".xlsx,.xml,application/xml,text/xml,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
              onChange={(event) => void handleFileChange(event)}
            />
            <button type="button" onClick={() => fileInputRef.current?.click()} disabled={saving || !selectedBankAccountId}>
              {saving && fileName ? "Cargando…" : "Cargar EXCEL"}
            </button>
            <button
              type="button"
              className="ghost"
              onClick={() => {
                setManualOpen((open) => !open);
                setImportError(null);
                setMessage(null);
              }}
              disabled={saving || !selectedBankAccountId}
            >
              {manualOpen ? "Cerrar carga manual" : "Cargar manualmente"}
            </button>
          </div>
        </div>

        {manualOpen && (
          <ManualTransfersForm
            rows={manualRows}
            saving={saving}
            onSubmit={(event) => void handleManualSubmit(event)}
            onPaste={handleManualGridPaste}
            onUpdateRow={updateManualRow}
            onRemoveRow={(rowId) => setManualRows((current) => current.length > 1 ? current.filter((row) => row.id !== rowId) : current)}
          />
        )}

        {importError && <p className="table-message error" role="alert">{importError}</p>}
        {deleteError && <p className="table-message error" role="alert">{deleteError}</p>}
        {bankAccountsError && <p className="table-message error" role="alert">{bankAccountsError}</p>}
        {message && <p className="transfer-success" role="status">{message}</p>}

        {loading ? (
          <p className="table-message" role="status">Cargando transferencias…</p>
        ) : loadError ? (
          <p className="table-message error" role="alert">{loadError}</p>
        ) : transfers.length === 0 ? (
          <div className="empty-table">
            <p>No hay transferencias cargadas</p>
            <span>Carga transferencias para visualizarlas.</span>
          </div>
        ) : (
          <div className="spreadsheet-wrap">
            <table className="spreadsheet-table transfers-table">
              <thead>
                <tr>
                  <th scope="col">Fecha</th>
                  <th scope="col">Descripción</th>
                  <th scope="col">Abono</th>
                  <th scope="col">Cargo</th>
                  <th scope="col">Estado</th>
                  <th scope="col" className="transfer-actions-heading"><span className="visually-hidden">Acciones</span></th>
                </tr>
              </thead>
              <tbody>
                {transfers.map((transfer) => (
                  <tr
                    key={transfer.id}
                    className={`transfer-selectable${selectedTransfer?.id === transfer.id ? " transfer-selected" : ""}`}
                    tabIndex={0}
                    aria-label={`Seleccionar transferencia ${formatDate(transfer.date)}, ${formatTransferAmount(transfer.amount)}`}
                    onClick={() => setSelectedTransfer(transfer)}
                    onKeyDown={(event) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); setSelectedTransfer(transfer); } }}
                  >
                    <td>{formatDate(transfer.date)}</td>
                    <td>{transfer.description || "—"}</td>
                    <td className="transfer-amount">{formatTransferAmount(transfer.amount)}</td>
                    <td className="transfer-amount">{formatTransferAmount(transfer.charge)}</td>
                    <td>Pendiente</td>
                    <td className="transfer-actions-cell">
                      <button
                        type="button"
                        className="ghost transfer-delete-button"
                        aria-label={`Eliminar transferencia ${formatDate(transfer.date)}, ${formatTransferAmount(transfer.amount)}`}
                        disabled={deletingTransferId !== null}
                        onClick={(event) => {
                          event.stopPropagation();
                          setDeleteError(null);
                          setTransferToDelete(transfer);
                        }}
                      >
                        {deletingTransferId === transfer.id ? "Eliminando…" : "Eliminar"}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
      {selectedTransfer && (
        <MatchingPaymentsPanel
          transfer={selectedTransfer}
          payments={matchingPayments}
          loading={paymentsLoading}
          error={paymentsError}
          selectedPaymentId={selectedPaymentId}
          confirming={confirming}
          onClose={() => setSelectedTransfer(null)}
          onSelectPayment={setSelectedPaymentId}
          onConfirm={() => void handleConfirmSelectedPayment()}
        />
      )}
      {transferToDelete && (
        <div
          className="dialog-backdrop transfer-delete-backdrop"
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget && deletingTransferId === null) {
              setTransferToDelete(null);
              setDeleteError(null);
            }
          }}
        >
          <section
            className="dialog transfer-delete-dialog"
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="delete-transfer-title"
            aria-describedby="delete-transfer-description"
            onKeyDown={(event) => {
              if (event.key === "Escape" && deletingTransferId === null) {
                setTransferToDelete(null);
                setDeleteError(null);
              }
            }}
          >
            <header className="transfer-delete-dialog-header">
              <span className="transfer-delete-icon" aria-hidden="true">!</span>
              <div>
                <p className="eyebrow">Acción permanente</p>
                <h2 id="delete-transfer-title">Eliminar transferencia</h2>
              </div>
            </header>
            <div className="transfer-delete-content">
              <p id="delete-transfer-description">Esta transferencia se eliminará de la base de datos y ya no aparecerá en la lista.</p>
              <div className="transfer-delete-summary">
                <span>{formatDate(transferToDelete.date)}</span>
                <strong>{formatTransferAmount(transferToDelete.amount)}</strong>
                <span>{transferToDelete.description || "Sin descripción"}</span>
              </div>
              {deleteError && <p className="error" role="alert">{deleteError}</p>}
            </div>
            <footer className="dialog-actions transfer-delete-actions">
              <button
                type="button"
                className="ghost"
                autoFocus
                disabled={deletingTransferId !== null}
                onClick={() => { setTransferToDelete(null); setDeleteError(null); }}
              >
                Cancelar
              </button>
              <button
                type="button"
                className="transfer-delete-confirm"
                disabled={deletingTransferId !== null}
                onClick={() => void handleDeleteTransfer()}
              >
                {deletingTransferId === transferToDelete.id ? "Eliminando…" : "Sí, eliminar"}
              </button>
            </footer>
          </section>
        </div>
      )}
    </AppShell>
  );
}
