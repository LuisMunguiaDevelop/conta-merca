import type { MatchingPayment } from "../api/transfersApi";
import type { Transfer } from "../types";
import { formatDate } from "../../../shared/utils/formatDate";
import { formatTransferAmount } from "../utils/formatTransferAmount";

type MatchingPaymentsPanelProps = {
  transfer: Transfer;
  payments: MatchingPayment[];
  loading: boolean;
  error: string | null;
  selectedPaymentId: string | null;
  confirming: boolean;
  onClose: () => void;
  onSelectPayment: (paymentId: string) => void;
  onConfirm: () => void;
};

export function MatchingPaymentsPanel({
  transfer,
  payments,
  loading,
  error,
  selectedPaymentId,
  confirming,
  onClose,
  onSelectPayment,
  onConfirm,
}: MatchingPaymentsPanelProps) {
  const sameAccountPayments = payments.filter(
    (payment) => payment.accountId === transfer.bankAccountId,
  );
  const differentAccountPayments = payments.filter(
    (payment) => payment.accountId !== transfer.bankAccountId,
  );

  const renderPayment = (payment: MatchingPayment) => (
    <label
      key={payment.id}
      className={`matching-payment-card${selectedPaymentId === payment.id ? " selected" : ""}${payment.confirmed ? " already-confirmed" : ""}`}
    >
      <input
        type="radio"
        name="matching-payment"
        value={payment.id}
        checked={selectedPaymentId === payment.id}
        onChange={() => onSelectPayment(payment.id)}
        disabled={payment.confirmed || !payment.orderId || confirming}
      />
      <span className="matching-payment-details">
        <strong>{payment.clientName}</strong>
        <span>Orden {payment.orderNumber ?? "—"}</span>
        <span>Fecha de pago: {payment.date ? formatDate(payment.date) : "—"}</span>
        <span>{formatTransferAmount(payment.amount)} · {payment.type}</span>
        {payment.accountId !== transfer.bankAccountId && (
          <span className="matching-payment-account">
            Cuenta: {payment.accountName}
          </span>
        )}
      </span>
      {payment.confirmed && <span className="matching-payment-status">Confirmado</span>}
    </label>
  );

  return (
    <>
      <button className="transfer-panel-backdrop" aria-label="Cerrar pagos coincidentes" onClick={onClose} />
      <aside className="transfer-payment-panel" aria-labelledby="transfer-payment-title">
        <header className="transfer-payment-panel-header">
          <div>
            <p className="eyebrow">Buscador de pagos</p>
            <h2 id="transfer-payment-title">Pagos que coinciden</h2>
          </div>
          <button type="button" className="ghost" aria-label="Cerrar panel" onClick={onClose}>
            Cerrar
          </button>
        </header>
        <div className="transfer-payment-summary">
          <strong>{formatTransferAmount(transfer.amount)}</strong>
          <span>
            {formatDate(transfer.date)} · {transfer.description || "Transferencia"}
          </span>
        </div>
        {loading ? (
          <p className="table-message" role="status">Cargando pagos…</p>
        ) : error ? (
          <p className="table-message error" role="alert">{error}</p>
        ) : payments.length === 0 ? (
          <p className="table-message">Ningún pago coincide con esta transferencia.</p>
        ) : (
          <div className="matching-payments-list">
            {sameAccountPayments.map(renderPayment)}
            {differentAccountPayments.length > 0 && (
              <>
                <div className="matching-payments-divider">
                  <span>Otra cuenta bancaria</span>
                </div>
                {differentAccountPayments.map(renderPayment)}
              </>
            )}
          </div>
        )}
        {error && payments.length > 0 && <p className="table-message error" role="alert">{error}</p>}
        <footer className="transfer-payment-panel-footer">
          <button
            type="button"
            onClick={onConfirm}
            disabled={!selectedPaymentId || confirming || loading}
          >
            {confirming ? "Confirmando…" : "Confirmar pago"}
          </button>
        </footer>
      </aside>
    </>
  );
}
