import { useEffect, useState } from "react";
import { formatDate } from "../../../shared/utils/formatDate";
import { getFavorBalance } from "../../clients/api/clientsApi";
import { getBankAccounts } from "../../configuration/api/bankAccountsApi";
import type { BankAccount } from "../../configuration/types";
import {
  getOrderPayments,
  updateOrderPayment,
  type OrderPayment,
} from "../api/paymentsApi";
import {
  getOrderResumeData,
  updateSalesOrderPayedCheck,
  updateSalesOrderProductStatus,
  type SalesOrderProduct,
  type OrderResumeData,
} from "../api/ordersApi";
import {
  applyFavorBalance,
  getGeneratedFavorStatus,
  syncGeneratedFavorBalance,
} from "../api/generatedFavorBalance";
import { OrderFavorTrace } from "../../favor/components/OrderFavorTrace";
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
  return error instanceof Error ? error.message : "No se pudo cargar el resumen de la orden.";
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
  const [favorBalanceDescription, setFavorBalanceDescription] = useState("");
  const [applyingFavorBalance, setApplyingFavorBalance] = useState(false);
  const [favorBalanceError, setFavorBalanceError] = useState<string | null>(null);
  const [updatingProductStatusId, setUpdatingProductStatusId] = useState<string | null>(null);
  const [productStatusError, setProductStatusError] = useState<string | null>(null);
  const [editingPayment, setEditingPayment] = useState<OrderPayment | null>(null);
  const [editingPaymentAmount, setEditingPaymentAmount] = useState("");
  const [updatingPayment, setUpdatingPayment] = useState(false);
  const [paymentUpdateError, setPaymentUpdateError] = useState<string | null>(null);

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
        setError("No se proporcionó ninguna orden para este resumen.");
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
  const favorPaid = payments
    .filter((payment) => payment.type.trim().toUpperCase() === "SALDO A FAVOR APLICADO")
    .reduce((sum, payment) => sum + payment.amount, 0);
  const moneyPaid = payments
    .filter((payment) => payment.type.trim().toUpperCase() !== "SALDO A FAVOR APLICADO")
    .reduce((sum, payment) => sum + payment.amount, 0);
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
  function openPaymentEdit(payment: OrderPayment) {
    if (
      payment.confirmed ||
      payment.centsAdjustment ||
      payment.type.trim().toUpperCase() === "SALDO A FAVOR APLICADO"
    ) {
      setPaymentUpdateError("Los pagos confirmados o generados por saldo a favor no se pueden editar.");
      return;
    }
    setEditingPayment(payment);
    setEditingPaymentAmount(String(payment.amount));
    setPaymentUpdateError(null);
  }
  async function handleUpdatePayment() {
    if (!editingPayment) return;
    const amount = Number(editingPaymentAmount);
    if (!Number.isFinite(amount) || amount <= 0) {
      setPaymentUpdateError("Ingresa un monto de pago mayor que cero.");
      return;
    }
    setUpdatingPayment(true);
    setPaymentUpdateError(null);
    try {
      const updated = await updateOrderPayment(editingPayment.id, { amount });
      setPayments((current) =>
        current.map((payment) => (payment.id === updated.id ? updated : payment)),
      );
      setEditingPayment(null);
      setSummaryReloadKey((current) => current + 1);
      localStorage.setItem(
        "conta-merca-order-updated",
        JSON.stringify({ orderId: orderIdFromHash(), at: Date.now() }),
      );
      const status = await getGeneratedFavorStatus(orderIdFromHash());
      setPendingGeneratedFavor(status.pendingAmount > 0 ? status.pendingAmount : null);
      setGeneratedFavorAmount(status.creditedAmount + status.pendingAmount > 0
        ? Math.round((status.creditedAmount + status.pendingAmount) * 100) / 100
        : null);
      setEffectivePaidAmount(status.effectivePaid);
    } catch (updateError) {
      setPaymentUpdateError(getErrorMessage(updateError));
    } finally {
      setUpdatingPayment(false);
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
  const favorBalanceToApply =
    favorBalance !== null && amountLeft !== null
      ? Math.round(
          Math.min(favorBalance, Math.max(amountLeft, 0)) * 100,
        ) / 100
      : 0;
  const remainingFavorBalance =
    favorBalance === null
      ? 0
      : Math.round((favorBalance - favorBalanceToApply) * 100) / 100;

  async function handleUpdateProductStatus(
    product: SalesOrderProduct,
    status: "NORMAL" | "CANCELADO" | "ACTUALIZADO",
  ) {
    setUpdatingProductStatusId(product.id);
    setProductStatusError(null);
    try {
      await updateSalesOrderProductStatus(product.id, status);
      setOrder((current) =>
        current
          ? {
              ...current,
              products: current.products.map((currentProduct) =>
                currentProduct.id === product.id
                  ? { ...currentProduct, status }
                  : currentProduct,
              ),
            }
          : current,
      );
      localStorage.setItem(
        "conta-merca-order-updated",
        JSON.stringify({ orderId: orderIdFromHash(), at: Date.now() }),
      );
      const favorStatus = await getGeneratedFavorStatus(orderIdFromHash());
      setPendingGeneratedFavor(favorStatus.pendingAmount > 0 ? favorStatus.pendingAmount : null);
      setGeneratedFavorAmount(favorStatus.creditedAmount + favorStatus.pendingAmount > 0
        ? Math.round((favorStatus.creditedAmount + favorStatus.pendingAmount) * 100) / 100
        : null);
      setEffectivePaidAmount(favorStatus.effectivePaid);
    } catch (statusError) {
      setProductStatusError(getErrorMessage(statusError));
    } finally {
      setUpdatingProductStatusId(null);
    }
  }

  async function handleApplyFavorBalance() {
    if (!order || favorBalanceToApply <= 0) return;
    setApplyingFavorBalance(true);
    setFavorBalanceError(null);
    try {
      const result = await applyFavorBalance(
        orderIdFromHash(),
        favorBalanceToApply,
        favorBalanceDescription.trim() || null,
        new Date().toISOString(),
      );
      setFavorBalance(result.clientBalance);
      setPayments(await getOrderPayments(orderIdFromHash()));
      const status = await getGeneratedFavorStatus(orderIdFromHash());
      setPendingGeneratedFavor(status.pendingAmount > 0 ? status.pendingAmount : null);
      setGeneratedFavorAmount(status.creditedAmount + status.pendingAmount > 0
        ? Math.round((status.creditedAmount + status.pendingAmount) * 100) / 100
        : null);
      setEffectivePaidAmount(status.effectivePaid);
      setFavorBalanceDescription("");
    } catch (applyError) {
      setFavorBalanceError(
        applyError instanceof Error
          ? applyError.message
          : "No se pudo aplicar el saldo a favor del cliente.",
      );
    } finally {
      setApplyingFavorBalance(false);
    }
  }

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
      setCopyMessage("Orden copiada. Pégala en Excel.");
    } catch (copyFailure) {
      setCopyError(getErrorMessage(copyFailure));
    }
  }

  return (
    <main className="order-resume-window">
      {loading ? <p role="status">Cargando el resumen de la orden…</p> : error ? <p className="table-message error" role="alert">{error}</p> : order ? (
        <>
        <section className="content-card order-details-page" aria-labelledby="order-resume-title">
          <div className="content-card-header">
            <div>
              <p className="eyebrow">Ventas</p>
              <h2 id="order-resume-title">Resumen de la orden</h2>
            </div>
            <button type="button" className="ghost" onClick={() => void handleCopyOrderAsExcel()}>
              Copiar como Excel
            </button>
          </div>
          <div className="order-details-content">
            <div className="order-details-summary">
              <div><span>Cliente</span><strong>{order.clientName ?? "Cliente desconocido"}</strong></div>
              <div><span>Número interno</span><strong>{order.internalNumber ?? "—"}</strong></div>
              <div><span>Subtotal (USD)</span><strong>{formatMoney(getOrderSubtotal(order.products))}</strong></div>
              <div className={paidInFull ? "order-total-paid" : undefined}><span>Total (MXN)</span><strong>{formatMoney(order.total)}</strong></div>
            </div>
          </div>

          <div className="order-tabs" role="tablist" aria-label="Secciones de la orden">
            <button id="resume-payments-tab" type="button" role="tab" className={`order-tab ${activeTab === "payments" ? "active" : ""}`} aria-selected={activeTab === "payments"} aria-controls="resume-payments-panel" onClick={() => setActiveTab("payments")}>Pagos</button>
            <button id="resume-products-tab" type="button" role="tab" className={`order-tab ${activeTab === "products" ? "active" : ""}`} aria-selected={activeTab === "products"} aria-controls="resume-products-panel" onClick={() => setActiveTab("products")}>Productos</button>
          </div>

          <section id="resume-payments-panel" className="order-tab-panel order-payments-panel" role="tabpanel" aria-labelledby="resume-payments-tab" hidden={activeTab !== "payments"}>
            <div className="payments-summary">
              <div className="payments-total-paid">
                <span>Total pagado (MXN)</span>
                <div className="payments-total-paid-line">
                  <strong>{formatMoney(moneyPaid)}</strong>
                  <span className="payments-payment-chip">con dinero</span>
                </div>
                <div className="payments-total-paid-line">
                  <strong>{formatMoney(favorPaid)}</strong>
                  <span className="payments-favor-chip">con saldo a favor</span>
                </div>
              </div>
              <div>
                <span>Restante (MXN)</span>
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
              {paidInFull && <span className="payment-paid-status">Pagada</span>}
            </div>
            <p className="payments-summary-note">Todos los pagos registrados cuentan para el saldo, sin importar su estado de confirmación.</p>
            {copyMessage && <p className="banner" role="status">{copyMessage}</p>}
            {copyError && <p className="error" role="alert">{copyError}</p>}
            {generatedFavorMessage && <p className="overpayment-favor-success" role="status">{generatedFavorMessage}</p>}
            {generatedFavorError && (
              <div className="payments-load-error">
                <p className="table-message error" role="alert">{generatedFavorError}</p>
                <button type="button" className="ghost" onClick={() => void syncOrderFavorBalance()}>Reintentar</button>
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
            {favorBalance !== null && favorBalance > 0 && amountLeft !== null && amountLeft > 0 && (
              <section className="apply-favor-balance" aria-labelledby="resume-apply-favor-title">
                <div>
                  <h3 id="resume-apply-favor-title">Aplicar saldo a favor del cliente</h3>
                  <p>Saldo disponible: <strong>{formatMoney(favorBalance)} MXN</strong>.</p>
                  <p>Monto del pago: <strong className="favor-balance-applied-amount">{formatMoney(favorBalanceToApply)} MXN</strong></p>
                  <p>Saldo del cliente después de aplicar: <strong className="favor-balance-remaining-amount">{formatMoney(remainingFavorBalance)} MXN</strong></p>
                </div>
                <label>
                  Descripción (opcional)
                  <input
                    type="text"
                    value={favorBalanceDescription}
                    onChange={(event) => setFavorBalanceDescription(event.target.value)}
                    disabled={applyingFavorBalance}
                    placeholder="Agrega un comentario"
                  />
                </label>
                <button
                  type="button"
                  onClick={() => void handleApplyFavorBalance()}
                  disabled={applyingFavorBalance || favorBalanceToApply <= 0}
                >
                  {applyingFavorBalance ? "Aplicando saldo…" : "Aplicar saldo"}
                </button>
              </section>
            )}
            {favorBalanceError && (
              <p className="table-message error" role="alert">{favorBalanceError}</p>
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
                  {savingPaidCheck ? "Guardando estado…" : "Marcar orden como pagada"}
                  <small>Úsalo si solo quedan unos pocos centavos por registrar.</small>
                </span>
              </label>
            )}
            {paidCheckError && <p className="table-message error" role="alert">{paidCheckError}</p>}
            {visiblePayments.length === 0 ? <p className="table-message">No hay pagos registrados para esta orden.</p> : (
              <div className="spreadsheet-wrap">
                <table className="spreadsheet-table order-payments-table">
                  <thead><tr><th>Fecha</th><th>Monto (MXN)</th><th>Tipo</th><th>Cuenta</th><th>Descripción</th><th>Estado</th><th>Acciones</th></tr></thead>
                  <tbody>{visiblePayments.map((payment) => (
                    <tr key={payment.id} className={payment.confirmed ? "payment-confirmed" : undefined}>
                      <td>{formatPaymentDate(payment.date)}</td>
                      <td className="payments-table-amount">{formatMoney(payment.amount)}</td>
                      <td>{payment.type}</td>
                      <td>{
                        payment.type.trim().toUpperCase() === "SALDO A FAVOR APLICADO"
                          ? "-"
                          : accounts.find((account) => account.id === payment.account)?.name ?? payment.account ?? "—"
                      }</td>
                      <td>{payment.description}</td>
                      <td>{payment.confirmed ? "Confirmado" : "Pendiente"}</td>
                      <td>
                        {!payment.confirmed &&
                          !payment.centsAdjustment &&
                          payment.type.trim().toUpperCase() !== "SALDO A FAVOR APLICADO" && (
                            <button
                              type="button"
                              className="ghost payment-confirm-button"
                              onClick={() => openPaymentEdit(payment)}
                              disabled={updatingPayment}
                            >
                              Editar
                            </button>
                          )}
                      </td>
                    </tr>
                  ))}</tbody>
                </table>
              </div>
            )}
            <OrderFavorTrace
              orderId={orderIdFromHash()}
              reloadKey={`${summaryReloadKey}-${payments.length}-${generatedFavorAmount}-${favorBalance}`}
            />
            {favorBalance !== null && favorBalance > 0 && <p className="payments-summary-note">Saldo a favor del cliente: <strong>{formatMoney(favorBalance)} MXN</strong></p>}
          </section>

          <section id="resume-products-panel" className="order-tab-panel" role="tabpanel" aria-labelledby="resume-products-tab" hidden={activeTab !== "products"}>
            {order.products.length === 0 ? <p className="table-message">No hay productos registrados para esta orden.</p> : (
              <div className="spreadsheet-wrap">
                <table className="spreadsheet-table order-products-table">
                  <thead><tr><th>Nombre del producto</th><th>Cantidad</th><th>Precio unitario (USD)</th><th>Total en dólares (USD)</th><th>Total en MXN</th><th>Estado</th></tr></thead>
                  <tbody>{order.products.map((product) => (
                    <tr
                      key={product.id}
                      className={
                        product.status === "CANCELADO"
                          ? "order-product-row-cancelled"
                          : product.status === "ACTUALIZADO"
                            ? "order-product-row-updated"
                            : undefined
                      }
                    >
                      <td>{product.productName ?? "—"}</td>
                      <td>{product.quantity ?? "—"}</td>
                      <td>{formatMoney(product.unitPrice)}</td>
                      <td>{formatMoney(productDollars(product))}</td>
                      <td>{formatMoney(productMxn(product, order.changeValue))}</td>
                      <td>
                        <select
                          className="order-product-status"
                          aria-label={`Cambiar estado de ${product.productName ?? "producto"}`}
                          value=""
                          disabled={updatingProductStatusId === product.id}
                          onChange={(event) => {
                            if (!event.target.value) return;
                            void handleUpdateProductStatus(
                              product,
                              event.target.value as "NORMAL" | "CANCELADO" | "ACTUALIZADO",
                            );
                          }}
                        >
                          <option value="">⋯</option>
                          <option value="ACTUALIZADO">Marcar como actualizado</option>
                          <option value="CANCELADO">Marcar como eliminado</option>
                          <option value="NORMAL">Marcar como normal</option>
                        </select>
                      </td>
                    </tr>
                  ))}</tbody>
                </table>
              </div>
            )}
            {productStatusError && (
              <p className="table-message error" role="alert">
                {productStatusError}
              </p>
            )}
          </section>
        </section>
        {editingPayment && (
          <div className="dialog-backdrop">
            <section
              className="dialog"
              role="alertdialog"
              aria-modal="true"
              aria-labelledby="edit-resume-payment-title"
            >
              <div className="dialog-header">
                <div>
                  <p className="eyebrow">Actualizar pago</p>
                  <h2 id="edit-resume-payment-title">Confirmar nuevo monto</h2>
                </div>
                <button
                  type="button"
                  className="dialog-close"
                  aria-label="Cerrar edición de pago"
                  onClick={() => setEditingPayment(null)}
                  disabled={updatingPayment}
                >
                  ×
                </button>
              </div>
              <div className="dialog-form">
                <p>Monto actual: <strong>{formatMoney(editingPayment.amount)} MXN</strong></p>
                <label>
                  Nuevo monto (MXN)
                  <input
                    type="number"
                    min="0.01"
                    step="0.01"
                    value={editingPaymentAmount}
                    onChange={(event) => setEditingPaymentAmount(event.target.value)}
                    disabled={updatingPayment}
                  />
                </label>
                {paymentUpdateError && (
                  <p className="table-message error" role="alert">{paymentUpdateError}</p>
                )}
                <div className="dialog-actions">
                  <button
                    type="button"
                    className="ghost"
                    onClick={() => setEditingPayment(null)}
                    disabled={updatingPayment}
                  >
                    Cancelar
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleUpdatePayment()}
                    disabled={updatingPayment}
                  >
                    {updatingPayment ? "Actualizando…" : "Confirmar actualización"}
                  </button>
                </div>
              </div>
            </section>
          </div>
        )}
        </>
      ) : null}
    </main>
  );
}
