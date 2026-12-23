import { useEffect, useState } from "react";
import { formatDate } from "../../../shared/utils/formatDate";
import { getFavorBalance } from "../../clients/api/clientsApi";
import { getBankAccounts } from "../../configuration/api/bankAccountsApi";
import type { BankAccount } from "../../configuration/types";
import {
  getOrderPayments,
  type OrderPayment,
} from "../api/paymentsApi";
import {
  getOrderResumeData,
  updateSalesOrderPayedCheck,
  type SalesOrderProduct,
  type OrderResumeData,
} from "../api/ordersApi";
import {
  getGeneratedFavorStatus,
  syncGeneratedFavorBalance,
} from "../api/generatedFavorBalance";
import { copyOrdersAsExcel } from "../utils/copyOrdersAsExcel";

type SummaryTab = "payments" | "products";

function formatMoney(value: number | null) {
  if (value === null) return "—";
  return `$${value.toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function formatPaymentDate(value: string) {
  return formatDate(value);
}

function productDollars(product: SalesOrderProduct) {
  if (product.quantity === null || product.unitPrice === null) return null;
  const total = product.quantity * product.unitPrice;
  return Number.isFinite(total) ? total : null;
}

function productMxn(product: SalesOrderProduct, changeValue: number | null) {
  const dollars = productDollars(product);
  if (dollars === null || changeValue === null) return null;
  const total = dollars * changeValue;
  return Number.isFinite(total) ? total : null;
}

function getOrderSubtotal(products: SalesOrderProduct[]) {
  let subtotal = 0;
  for (const product of products) {
    const total = productDollars(product);
    if (total === null) return null;
    subtotal += total;
  }
  return Number.isFinite(subtotal) ? subtotal : null;
}

function getErrorMessage(error: unknown) {
  return error instanceof Error ? error.message : "Couldn't load the order summary.";
}

function orderIdFromHash() {
  const query = window.location.hash.split("?").slice(1).join("?");
  return new URLSearchParams(query).get("orderId") ?? "";
}

export function OrderResumePage() {
  const [order, setOrder] = useState<OrderResumeData | null>(null);
  const [payments, setPayments] = useState<OrderPayment[]>([]);
  const [accounts, setAccounts] = useState<BankAccount[]>([]);
  const [favorBalance, setFavorBalance] = useState<number | null>(null);
  const [activeTab, setActiveTab] = useState<SummaryTab>("payments");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [paidCheckError, setPaidCheckError] = useState<string | null>(null);
  const [savingPaidCheck, setSavingPaidCheck] = useState(false);
  const [copyMessage, setCopyMessage] = useState<string | null>(null);
  const [copyError, setCopyError] = useState<string | null>(null);
  const [generatedFavorMessage, setGeneratedFavorMessage] = useState<string | null>(null);
  const [generatedFavorError, setGeneratedFavorError] = useState<string | null>(null);
  const [generatedFavorDescription, setGeneratedFavorDescription] = useState("");
  const [savingGeneratedFavor, setSavingGeneratedFavor] = useState(false);
  const [pendingGeneratedFavor, setPendingGeneratedFavor] = useState<number | null>(null);
  const [generatedFavorAmount, setGeneratedFavorAmount] = useState<number | null>(null);
  const [effectivePaidAmount, setEffectivePaidAmount] = useState<number | null>(null);
  const [summaryReloadKey, setSummaryReloadKey] = useState(0);

  useEffect(() => {
    function handleOrderUpdated(event: StorageEvent) {
      if (event.key !== "conta-merca-order-updated" || !event.newValue) return;
      try {
        const updated = JSON.parse(event.newValue) as { orderId?: string };
        if (updated.orderId === orderIdFromHash()) setSummaryReloadKey((current) => current + 1);
      } catch {
        setSummaryReloadKey((current) => current + 1);
      }
    }
    function handleWindowFocus() {
      setSummaryReloadKey((current) => current + 1);
    }
    window.addEventListener("storage", handleOrderUpdated);
    window.addEventListener("focus", handleWindowFocus);
    return () => {
      window.removeEventListener("storage", handleOrderUpdated);
      window.removeEventListener("focus", handleWindowFocus);
    };
  }, []);

  useEffect(() => {
    let active = true;
    const orderId = orderIdFromHash();

    async function loadSummary() {
      if (!orderId) {
        setError("No order was provided for this summary.");
        setLoading(false);
        return;
      }
      setGeneratedFavorMessage(null);
      setGeneratedFavorError(null);
      setGeneratedFavorDescription("");
      try {
        const [orderData, orderPayments] = await Promise.all([
          getOrderResumeData(orderId),
          getOrderPayments(orderId),
        ]);
        if (!active) return;
        setOrder(orderData);
        setPayments(orderPayments);

        const [clientBalance, bankAccounts, favorStatus] = await Promise.all([
          getFavorBalance(orderData.clientId).catch(() => null),
          getBankAccounts().catch(() => []),
          getGeneratedFavorStatus(orderId).catch(() => null),
        ]);
        if (active) {
          setFavorBalance(clientBalance);
          setAccounts(bankAccounts);
          setPendingGeneratedFavor(favorStatus && favorStatus.pendingAmount > 0 ? favorStatus.pendingAmount : null);
          const recordedAndPending = favorStatus
            ? Math.round(
                (favorStatus.creditedAmount + favorStatus.pendingAmount + Number.EPSILON) * 100,
              ) / 100
            : 0;
          setGeneratedFavorAmount(recordedAndPending > 0 ? recordedAndPending : null);
          setEffectivePaidAmount(favorStatus?.effectivePaid ?? null);
        }
      } catch (loadError) {
        if (active) setError(getErrorMessage(loadError));
      } finally {
        if (active) setLoading(false);
      }
    }

    void loadSummary();
    return () => { active = false; };
  }, [summaryReloadKey]);

  const totalPaid = payments.reduce(
    (sum, payment) => sum + payment.amount,
    0,
  );
  const visiblePayments = payments.filter(
    (payment) => !payment.centsAdjustment,
  );
  const amountLeft = order?.total === null || !order
    ? null
    : Math.round(
        (order.total - (effectivePaidAmount ?? totalPaid) + Number.EPSILON) * 100,
      ) / 100;
  async function syncOrderFavorBalance() {
    if (!order || pendingGeneratedFavor === null || pendingGeneratedFavor <= 0) return;
    if (!generatedFavorDescription.trim()) {
      setGeneratedFavorError("Agrega un comentario que explique el saldo a favor.");
      return;
    }
    setGeneratedFavorError(null);
    setSavingGeneratedFavor(true);
    try {
      const result = await syncGeneratedFavorBalance(
        orderIdFromHash(),
        order.clientId,
        pendingGeneratedFavor,
        generatedFavorDescription.trim() || null,
      );
      setFavorBalance(result.clientBalance);
      setGeneratedFavorMessage(result.creditedAmount > 0
        ? `Se agregaron ${formatMoney(result.creditedAmount)} MXN al saldo a favor del cliente.`
        : "No hay excedente confirmado pendiente de registrar.");
      if (result.creditedAmount <= 0) {
        const status = await getGeneratedFavorStatus(orderIdFromHash());
        setPendingGeneratedFavor(status.pendingAmount > 0 ? status.pendingAmount : null);
        setGeneratedFavorAmount(status.creditedAmount + status.pendingAmount > 0
          ? Math.round((status.creditedAmount + status.pendingAmount) * 100) / 100
          : null);
        setEffectivePaidAmount(status.effectivePaid);
      } else {
        const status = await getGeneratedFavorStatus(orderIdFromHash());
        setPendingGeneratedFavor(status.pendingAmount > 0 ? status.pendingAmount : null);
        setGeneratedFavorAmount(status.creditedAmount + status.pendingAmount > 0
          ? Math.round((status.creditedAmount + status.pendingAmount) * 100) / 100
          : null);
        setEffectivePaidAmount(status.effectivePaid);
      }
      setGeneratedFavorDescription("");
    } catch (syncError) {
      setGeneratedFavorError(getErrorMessage(syncError));
    } finally {
      setSavingGeneratedFavor(false);
    }
  }
  const paidInFull =
    order !== null &&
    (
      order.payedCheck ||
      (
        order.total !== null &&
        order.total > 0 &&
        amountLeft !== null &&
        amountLeft <= 0 &&
        effectivePaidAmount !== null &&
        effectivePaidAmount >= order.total &&
        pendingGeneratedFavor === null
      )
    );
  const canMarkOrderAsPaid = Boolean(
    order && !order.payedCheck && amountLeft !== null && amountLeft > 0 && amountLeft <= 1,
  );

  async function handlePaidCheckChange(payedCheck: boolean) {
    if (!order) return;
    setSavingPaidCheck(true);
    setPaidCheckError(null);
    try {
      await updateSalesOrderPayedCheck(
        new URLSearchParams(window.location.hash.split("?").slice(1).join("?")).get("orderId") ?? "",
        payedCheck,
      );
      setOrder((current) => current ? { ...current, payedCheck } : current);
      setSummaryReloadKey((current) => current + 1);
      localStorage.setItem("conta-merca-order-updated", JSON.stringify({ orderId: orderIdFromHash(), at: Date.now() }));
    } catch (updateError) {
      setPaidCheckError(getErrorMessage(updateError));
    } finally {
      setSavingPaidCheck(false);
    }
  }

  async function handleCopyOrderAsExcel() {
    if (!order) return;
    setCopyMessage(null);
    setCopyError(null);
    try {
      await copyOrdersAsExcel([{
        internalNumber: order.internalNumber,
        clientName: order.clientName,
        products: order.products,
      }], order.sellDate);
      setCopyMessage("Order copied. Paste it into Excel.");
    } catch (copyFailure) {
      setCopyError(getErrorMessage(copyFailure));
    }
  }

  return (
    <main className="order-resume-window">
      {loading ? <p role="status">Loading order summary…</p> : error ? <p className="table-message error" role="alert">{error}</p> : order ? (
        <section className="content-card order-details-page" aria-labelledby="order-resume-title">
          <div className="content-card-header">
            <div>
              <p className="eyebrow">Ventas</p>
              <h2 id="order-resume-title">Order summary</h2>
            </div>
            <button type="button" className="ghost" onClick={() => void handleCopyOrderAsExcel()}>
              Copy as Excel
            </button>
          </div>
          <div className="order-details-content">
            <div className="order-details-summary">
              <div><span>Client</span><strong>{order.clientName ?? "Unknown client"}</strong></div>
              <div><span>Internal number</span><strong>{order.internalNumber ?? "—"}</strong></div>
              <div><span>Subtotal (USD)</span><strong>{formatMoney(getOrderSubtotal(order.products))}</strong></div>
              <div className={paidInFull ? "order-total-paid" : undefined}><span>Total (MXN)</span><strong>{formatMoney(order.total)}</strong></div>
            </div>
          </div>

          <div className="order-tabs" role="tablist" aria-label="Order sections">
            <button id="resume-payments-tab" type="button" role="tab" className={`order-tab ${activeTab === "payments" ? "active" : ""}`} aria-selected={activeTab === "payments"} aria-controls="resume-payments-panel" onClick={() => setActiveTab("payments")}>Payments</button>
            <button id="resume-products-tab" type="button" role="tab" className={`order-tab ${activeTab === "products" ? "active" : ""}`} aria-selected={activeTab === "products"} aria-controls="resume-products-panel" onClick={() => setActiveTab("products")}>Products</button>
          </div>

          <section id="resume-payments-panel" className="order-tab-panel order-payments-panel" role="tabpanel" aria-labelledby="resume-payments-tab" hidden={activeTab !== "payments"}>
            <div className="payments-summary">
              <div><span>Total paid (MXN)</span><strong>{formatMoney(totalPaid)}</strong></div>
              <div>
                <span>Left (MXN)</span>
                <div className="payments-balance-line">
                  <strong>{formatMoney(amountLeft)}</strong>
                  {amountLeft !== null && amountLeft < 0 && (
                    <span className="favor-balance-generated-chip" role="status">
                      Excedente por saldo a favor
                    </span>
                  )}
                </div>
              </div>
              {generatedFavorAmount !== null && generatedFavorAmount > 0 && (
                <div>
                  <span>Saldo a favor generado</span>
                  <strong>{formatMoney(generatedFavorAmount)} MXN</strong>
                </div>
              )}
              {paidInFull && <span className="payment-paid-status">Already paid</span>}
            </div>
            <p className="payments-summary-note">Todos los pagos registrados cuentan para el saldo, sin importar su estado de confirmación.</p>
            {copyMessage && <p className="banner" role="status">{copyMessage}</p>}
            {copyError && <p className="error" role="alert">{copyError}</p>}
            {generatedFavorMessage && <p className="overpayment-favor-success" role="status">{generatedFavorMessage}</p>}
            {generatedFavorError && (
              <div className="payments-load-error">
                <p className="table-message error" role="alert">{generatedFavorError}</p>
                <button type="button" className="ghost" onClick={() => void syncOrderFavorBalance()}>Retry</button>
              </div>
            )}
            {pendingGeneratedFavor !== null && pendingGeneratedFavor > 0 && (
              <section className="overpayment-favor-prompt" aria-labelledby="resume-favor-title" role="group">
                <div>
                  <h3 id="resume-favor-title">Saldo a favor pendiente de guardar</h3>
                  <p><strong>{formatMoney(pendingGeneratedFavor)} MXN</strong> puede agregarse al saldo del cliente.</p>
                </div>
                <label>
                  Comentario
                  <input
                    type="text"
                    value={generatedFavorDescription}
                    onChange={(event) => setGeneratedFavorDescription(event.target.value)}
                    disabled={savingGeneratedFavor}
                    placeholder="Ej. Pago de más"
                  />
                </label>
                <button type="button" onClick={() => void syncOrderFavorBalance()} disabled={savingGeneratedFavor}>
                  {savingGeneratedFavor ? "Guardando…" : "Agregar saldo"}
                </button>
              </section>
            )}
            {canMarkOrderAsPaid && (
              <label className="order-paid-check">
                <input
                  type="checkbox"
                  checked={order.payedCheck}
                  onChange={(event) => void handlePaidCheckChange(event.target.checked)}
                  disabled={savingPaidCheck}
                />
                <span>
                  {savingPaidCheck ? "Saving status…" : "Mark order as paid"}
                  <small>Use this if only a few cents remain to be recorded.</small>
                </span>
              </label>
            )}
            {paidCheckError && <p className="table-message error" role="alert">{paidCheckError}</p>}
            {visiblePayments.length === 0 ? <p className="table-message">No payments recorded for this order.</p> : (
              <div className="spreadsheet-wrap">
                <table className="spreadsheet-table order-payments-table">
                  <thead><tr><th>Date</th><th>Amount (MXN)</th><th>Type</th><th>Account</th><th>Description</th><th>Status</th></tr></thead>
                  <tbody>{visiblePayments.map((payment) => (
                    <tr key={payment.id} className={payment.confirmed ? "payment-confirmed" : undefined}>
                      <td>{formatPaymentDate(payment.date)}</td>
                      <td className="payments-table-amount">{formatMoney(payment.amount)}</td>
                      <td>{payment.type}</td>
                      <td>{accounts.find((account) => account.id === payment.account)?.name ?? payment.account ?? "—"}</td>
                      <td>{payment.description}</td>
                      <td>{payment.confirmed ? "Confirmed" : "Pending"}</td>
                    </tr>
                  ))}</tbody>
                </table>
              </div>
            )}
            {favorBalance !== null && favorBalance > 0 && <p className="payments-summary-note">Client favor balance: <strong>{formatMoney(favorBalance)} MXN</strong></p>}
          </section>

          <section id="resume-products-panel" className="order-tab-panel" role="tabpanel" aria-labelledby="resume-products-tab" hidden={activeTab !== "products"}>
            {order.products.length === 0 ? <p className="table-message">No products recorded for this order.</p> : (
              <div className="spreadsheet-wrap">
                <table className="spreadsheet-table order-products-table">
                  <thead><tr><th>Product name</th><th>Quantity</th><th>Unit price (USD)</th><th>Total dollars (USD)</th><th>Total MXN</th></tr></thead>
                  <tbody>{order.products.map((product) => (
                    <tr key={product.id}>
                      <td>{product.productName ?? "—"}</td>
                      <td>{product.quantity ?? "—"}</td>
                      <td>{formatMoney(product.unitPrice)}</td>
                      <td>{formatMoney(productDollars(product))}</td>
                      <td>{formatMoney(productMxn(product, order.changeValue))}</td>
                    </tr>
                  ))}</tbody>
                </table>
              </div>
            )}
          </section>
        </section>
      ) : null}
    </main>
  );
}
