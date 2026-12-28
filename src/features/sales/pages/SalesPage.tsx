import {
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent as ReactKeyboardEvent,
} from "react";
import { invoke } from "@tauri-apps/api/core";
import { downloadDir, join } from "@tauri-apps/api/path";
import { revealItemInDir } from "@tauri-apps/plugin-opener";
import { AppShell } from "../../../shared/layout/AppShell";
import { formatDate } from "../../../shared/utils/formatDate";
import { createOrderScreenshot } from "../utils/orderScreenshot";
import { createImpaymentsReport, type ImpaymentReportRow } from "../utils/impaymentsReport";
import { copyOrdersAsExcel } from "../../orders/utils/copyOrdersAsExcel";
import {
  createSalesOrderProduct,
  deleteSalesOrderProduct,
  createEmptySalesOrder,
  getSalesOrderProducts,
  getSalesOrderById,
  getOrderCountForSellDate,
  getSalesOrdersForSellDate,
  updateSalesOrderComments,
  updateSalesOrderPayedCheck,
  updateSalesOrderProductQuantity,
  updateSalesOrderProductStatus,
  type SalesOrder,
  type SalesOrderProduct,
} from "../../orders/api/ordersApi";
import {
  confirmOrderPayment,
  createOrderPayment,
  getOrderPayments,
  updateOrderPayment,
  type OrderPayment,
} from "../../orders/api/paymentsApi";
import {
  getGeneratedFavorStatus,
  syncGeneratedFavorBalance,
} from "../../orders/api/generatedFavorBalance";
import { OrderFavorTrace } from "../../favor/components/OrderFavorTrace";
import { getFavorBalance } from "../../clients/api/clientsApi";
import { getBankAccounts } from "../../configuration/api/bankAccountsApi";
import { backendRequest } from "../../../lib/backend";
import {
  DEFAULT_BANK_ACCOUNT_KEY,
  type BankAccount,
} from "../../configuration/types";
import { TestPage } from "../../test/pages/TestPage";
import { createSellDate, getSellDates } from "../../sell-dates/api/sellDatesApi";
import type { SellDate } from "../../sell-dates/types";
import { AddSellDateDialog } from "../../sell-dates/components/AddSellDateDialog";
import { CopyPendingBalanceButton } from "../components/CopyPendingBalanceButton";
import { CreateEmptyOrderDialog } from "../components/CreateEmptyOrderDialog";
import { getProducts } from "../../inventory/api/productsApi";
import type { Product } from "../../inventory/types";

const MAX_SELL_DATES = 10;

type OrderDetailsTab = "payments" | "products" | "comments";
type OrderPaymentFilter = "all" | "partial" | "paid" | "unpaid" | "favor";

const ORDER_PAYMENT_FILTERS: { id: OrderPaymentFilter; label: string }[] = [
  { id: "all", label: "Todas" },
  { id: "partial", label: "Parcialmente pagado" },
  { id: "paid", label: "Pagado" },
  { id: "unpaid", label: "Sin pago" },
  { id: "favor", label: "Generó saldo a favor" },
];

/** Money that still counts for this order: what it gave away as favor balance no longer does. */
function getEffectivePaid(order: SalesOrder) {
  return Math.max(Math.round((order.payed - order.favorCredited) * 100) / 100, 0);
}

function getOrderPaymentStatus(order: SalesOrder): "paid" | "unpaid" | "partial" {
  const paid = getEffectivePaid(order);
  if (order.payedCheck) return "paid";
  if (order.total !== null && paid >= order.total && (paid > 0 || order.favorCredited > 0)) return "paid";
  return paid <= 0 ? "unpaid" : "partial";
}

function matchesOrderPaymentFilter(
  order: SalesOrder,
  filter: OrderPaymentFilter,
) {
  if (filter === "all") return true;
  if (filter === "favor") {
    return order.favorCredited > 0 || (order.total !== null && order.payed > order.total);
  }
  return getOrderPaymentStatus(order) === filter;
}

function getCommentLineCount(comments: string | null) {
  const trimmedComments = comments?.trim();
  return trimmedComments ? trimmedComments.split(/\r\n|\r|\n/).length : 0;
}

function getLocalDateTimeInputValue() {
  const now = new Date();
  now.setMinutes(now.getMinutes() - now.getTimezoneOffset());
  return now.toISOString().slice(0, 16);
}

function getNewestSellDates(dates: SellDate[]) {
  return dates
    .slice()
    .sort((first, second) => second.date.localeCompare(first.date))
    .slice(0, MAX_SELL_DATES);
}

function includeSellDate(dates: SellDate[], selectedId: string | null): SellDate[] {
  const newest = getNewestSellDates(dates);
  if (!selectedId || newest.some((date) => String(date.id) === selectedId)) return newest;
  const selected = dates.find((date) => String(date.id) === selectedId);
  if (!selected) return newest;
  return [...newest.slice(0, MAX_SELL_DATES - 1), selected]
    .sort((first, second) => second.date.localeCompare(first.date));
}

/** Keeps extra decimals so the rate shown is the one used in the totals. */
function formatExchangeRate(value: number | null | undefined) {
  if (value === null || value === undefined) return "No registrado";
  return `$${value.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 12 })}`;
}

function formatMoney(amount: number | null) {
  if (amount === null) return "—";
  return `$${amount.toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function formatPaymentDate(value: string) {
  return formatDate(value);
}

function getProductTotalDollars(product: SalesOrderProduct) {
  if (product.quantity === null || product.unitPrice === null) return null;
  const total = product.quantity * product.unitPrice;
  return Number.isFinite(total) ? total : null;
}

function getProductTotalMxn(
  product: SalesOrderProduct,
  changeValue: number | null | undefined,
) {
  const totalDollars = getProductTotalDollars(product);
  if (
    totalDollars === null ||
    changeValue === null ||
    changeValue === undefined ||
    !Number.isFinite(changeValue)
  ) {
    return null;
  }
  const total = totalDollars * changeValue;
  return Number.isFinite(total) ? total : null;
}

function getOrderSubtotal(products: SalesOrderProduct[]) {
  let subtotal = 0;
  for (const product of products) {
    const productTotal = getProductTotalDollars(product);
    if (productTotal === null) return null;
    subtotal += productTotal;
  }
  return Number.isFinite(subtotal) ? subtotal : null;
}

function getOrderTotal(
  products: SalesOrderProduct[],
  changeValue: number | null | undefined,
) {
  if (changeValue === null || changeValue === undefined || !Number.isFinite(changeValue)) {
    return null;
  }

  let total = 0;
  for (const product of products) {
    const productTotal = getProductTotalDollars(product);
    if (productTotal === null) return null;
    total += productTotal * changeValue;
  }
  return Number.isFinite(total) ? total : null;
}

function getErrorMessage(error: unknown, fallback: string) {
  if (error instanceof Error) return error.message;
  if (typeof error === "string" && error.trim()) return error;
  if (
    typeof error === "object" &&
    error !== null &&
    "message" in error &&
    typeof error.message === "string"
  ) {
    return error.message;
  }
  return fallback;
}

export function SalesPage() {
  const [sellDates, setSellDates] = useState<SellDate[]>([]);
  const [selectedSellDateId, setSelectedSellDateId] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [showImportPage, setShowImportPage] = useState(false);
  const [sellDateDialogOpen, setSellDateDialogOpen] = useState(false);
  const [sellDateSubmitting, setSellDateSubmitting] = useState(false);
  const [sellDateSubmitError, setSellDateSubmitError] = useState<string | null>(null);
  const [emptyOrderOpen, setEmptyOrderOpen] = useState(false);
  const [emptyOrderSubmitting, setEmptyOrderSubmitting] = useState(false);
  const [emptyOrderError, setEmptyOrderError] = useState<string | null>(null);
  const [ordersReloadKey, setOrdersReloadKey] = useState(0);
  const [pendingOpenOrderId, setPendingOpenOrderId] = useState<string | null>(null);
  const [bulkNotice, setBulkNotice] = useState<string | null>(null);
  const [orderCount, setOrderCount] = useState<number | null>(null);
  const [loadingOrderCount, setLoadingOrderCount] = useState(false);
  const [orderCountError, setOrderCountError] = useState<string | null>(null);
  const [clientSearchTerm, setClientSearchTerm] = useState("");
  const [matchingOrders, setMatchingOrders] = useState<SalesOrder[]>([]);
  const [orderPaymentFilter, setOrderPaymentFilter] =
    useState<OrderPaymentFilter>("all");
  const [loadingMatchingOrders, setLoadingMatchingOrders] = useState(false);
  const [matchingOrdersError, setMatchingOrdersError] = useState<string | null>(
    null,
  );
  const [selectedOrder, setSelectedOrder] = useState<SalesOrder | null>(
    null,
  );
  const [orderCommentsDraft, setOrderCommentsDraft] = useState("");
  const [savingOrderComments, setSavingOrderComments] = useState(false);
  const [savingOrderPayedCheck, setSavingOrderPayedCheck] = useState(false);
  const [orderCommentsError, setOrderCommentsError] = useState<string | null>(
    null,
  );
  const [orderCommentsSaved, setOrderCommentsSaved] = useState(false);
  const [activeOrderTab, setActiveOrderTab] =
    useState<OrderDetailsTab>("payments");
  const paymentsTabRef = useRef<HTMLButtonElement>(null);
  const productsTabRef = useRef<HTMLButtonElement>(null);
  const commentsTabRef = useRef<HTMLButtonElement>(null);
  const selectedOrderId = selectedOrder?.id;
  const [orderProducts, setOrderProducts] = useState<SalesOrderProduct[]>(
    [],
  );
  const [quantityInputs, setQuantityInputs] = useState<Record<string, string>>(
    {},
  );
  const [loadingOrderProducts, setLoadingOrderProducts] = useState(false);
  const [orderProductsError, setOrderProductsError] = useState<string | null>(
    null,
  );
  const [orderPayments, setOrderPayments] = useState<OrderPayment[]>([]);
  const [loadingPayments, setLoadingPayments] = useState(false);
  const [paymentsError, setPaymentsError] = useState<string | null>(null);
  const [paymentReloadRequest, setPaymentReloadRequest] = useState(0);
  const [paymentActionError, setPaymentActionError] = useState<string | null>(
    null,
  );
  const [confirmingPaymentId, setConfirmingPaymentId] = useState<string | null>(
    null,
  );
  const [editingPayment, setEditingPayment] = useState<OrderPayment | null>(null);
  const [editingPaymentAmount, setEditingPaymentAmount] = useState("");
  const [updatingPayment, setUpdatingPayment] = useState(false);
  const [creatingPayment, setCreatingPayment] = useState(false);
  const [newPaymentAmount, setNewPaymentAmount] = useState("");
  const [newPaymentType, setNewPaymentType] = useState("");
  const [paymentAccounts, setPaymentAccounts] = useState<BankAccount[]>([]);
  const [loadingBankAccounts, setLoadingBankAccounts] = useState(true);
  const [bankAccountsError, setBankAccountsError] = useState<string | null>(null);
  const [newPaymentAccount, setNewPaymentAccount] = useState("");
  const [newPaymentDescription, setNewPaymentDescription] = useState("");
  const [newPaymentDate, setNewPaymentDate] = useState(
    getLocalDateTimeInputValue,
  );
  const [clientFavorBalance, setClientFavorBalance] = useState<number | null>(null);
  const [loadingFavorBalance, setLoadingFavorBalance] = useState(false);
  const [favorBalanceDescription, setFavorBalanceDescription] = useState("");
  const [applyingFavorBalance, setApplyingFavorBalance] = useState(false);
  const [pendingOverpayment, setPendingOverpayment] = useState<number | null>(null);
  const [generatedFavorAmount, setGeneratedFavorAmount] = useState<number | null>(null);
  const [effectivePaidAmount, setEffectivePaidAmount] = useState<number | null>(null);
  const [savingOverpaymentToBalance, setSavingOverpaymentToBalance] = useState(false);
  const [overpaymentDescription, setOverpaymentDescription] = useState("");
  const [overpaymentMessage, setOverpaymentMessage] = useState<string | null>(null);
  const [orderScreenshot, setOrderScreenshot] = useState<{
    blob: Blob;
    url: string;
  } | null>(null);
  const [orderScreenshotError, setOrderScreenshotError] = useState<
    string | null
  >(null);
  const [orderScreenshotCopyMessage, setOrderScreenshotCopyMessage] = useState<{
    kind: "success" | "error";
    text: string;
  } | null>(null);
  const [showScreenshotPendingBalance, setShowScreenshotPendingBalance] =
    useState(false);
  const [showScreenshotLatestFavorApplied, setShowScreenshotLatestFavorApplied] =
    useState(false);
  const [showScreenshotGeneratedFavor, setShowScreenshotGeneratedFavor] =
    useState(false);
  const [impaymentsReport, setImpaymentsReport] = useState<{
    blob: Blob;
    pdfBytes: Uint8Array;
    url: string;
  } | null>(null);
  const [generatingImpaymentsReport, setGeneratingImpaymentsReport] = useState(false);
  const [impaymentsReportError, setImpaymentsReportError] = useState<string | null>(null);
  const [impaymentsReportMessage, setImpaymentsReportMessage] = useState<string | null>(null);
  const [impaymentsPdfPath, setImpaymentsPdfPath] = useState<string | null>(null);
  const [savingImpaymentsPdf, setSavingImpaymentsPdf] = useState(false);
  const [copyOrdersMessage, setCopyOrdersMessage] = useState<string | null>(null);
  const [singleOrderCopyMessage, setSingleOrderCopyMessage] = useState<string | null>(null);
  const [singleOrderCopyError, setSingleOrderCopyError] = useState<string | null>(null);

  useEffect(() => {
    const message = window.sessionStorage.getItem("sales-bulk-result");
    if (message) {
      setBulkNotice(message);
      window.sessionStorage.removeItem("sales-bulk-result");
    }
  }, []);

  useEffect(() => {
    let active = true;
    async function loadBankAccounts() {
      try {
        const configuredAccounts = await getBankAccounts();
        if (!active) return;
        setPaymentAccounts(configuredAccounts);
        const defaultAccount = window.localStorage.getItem(
          DEFAULT_BANK_ACCOUNT_KEY,
        );
        const defaultBankAccount = configuredAccounts.find(
          (account) => account.bank_account === defaultAccount,
        );
        if (defaultBankAccount) {
          setNewPaymentAccount(defaultBankAccount.id);
        } else {
          setNewPaymentAccount("");
        }
      } catch (accountError) {
        if (active) {
          setBankAccountsError(
            getErrorMessage(accountError, "No se pudieron cargar las cuentas bancarias."),
          );
        }
      } finally {
        if (active) setLoadingBankAccounts(false);
      }
    }
    void loadBankAccounts();
    return () => {
      active = false;
    };
  }, []);
  const [deletingProductId, setDeletingProductId] = useState<string | null>(
    null,
  );
  const [updatingProductId, setUpdatingProductId] = useState<string | null>(
    null,
  );
  const [deleteProductError, setDeleteProductError] = useState<string | null>(
    null,
  );
  const [quantityUpdateError, setQuantityUpdateError] = useState<string | null>(
    null,
  );
  const [updatingStatusId, setUpdatingStatusId] = useState<string | null>(null);
  const [statusUpdateError, setStatusUpdateError] = useState<string | null>(null);
  const [inventorySearch, setInventorySearch] = useState("");
  const [inventoryResults, setInventoryResults] = useState<Product[]>([]);
  const [searchingInventory, setSearchingInventory] = useState(false);
  const [inventorySearchSubmitted, setInventorySearchSubmitted] = useState(false);
  const [selectedInventoryProduct, setSelectedInventoryProduct] = useState<Product | null>(null);
  const [newProductQuantity, setNewProductQuantity] = useState("1");
  const [addingProduct, setAddingProduct] = useState(false);
  const [addProductError, setAddProductError] = useState<string | null>(null);

  useEffect(() => {
    if (!orderScreenshot) return;
    return () => URL.revokeObjectURL(orderScreenshot.url);
  }, [orderScreenshot]);

  useEffect(() => {
    if (!impaymentsReport) return;
    return () => URL.revokeObjectURL(impaymentsReport.url);
  }, [impaymentsReport]);

  useEffect(() => {
    if (!orderScreenshot) return;

    function handleScreenshotKeyDown(event: KeyboardEvent) {
      if (event.key !== "Escape") return;
      setOrderScreenshot(null);
      setOrderScreenshotCopyMessage(null);
    }

    window.addEventListener("keydown", handleScreenshotKeyDown);
    return () => window.removeEventListener("keydown", handleScreenshotKeyDown);
  }, [orderScreenshot]);

  useEffect(() => {
    if (!impaymentsReport) return;

    function handleImpaymentsReportKeyDown(event: KeyboardEvent) {
      if (event.key !== "Escape") return;
      setImpaymentsReport(null);
      setImpaymentsReportMessage(null);
      setImpaymentsReportError(null);
      setImpaymentsPdfPath(null);
    }

    window.addEventListener("keydown", handleImpaymentsReportKeyDown);
    return () => window.removeEventListener("keydown", handleImpaymentsReportKeyDown);
  }, [impaymentsReport]);

  useEffect(() => {
    if (showImportPage) return;

    let active = true;
    setLoading(true);
    setError(null);

    async function loadSellDates() {
      try {
        const dates = await getSellDates();
        if (!active) return;

        const requestedId = new URLSearchParams(window.location.hash.split("?")[1] ?? "").get("sellDateId");
        const newestDates = includeSellDate(dates, requestedId);
        setSellDates(newestDates);
        const selectedDate = newestDates.find((date) => String(date.id) === requestedId) ?? newestDates[0];
        setSelectedSellDateId(String(selectedDate?.id ?? ""));
      } catch (loadError) {
        if (active) {
          setError(
            loadError instanceof Error
              ? loadError.message
              : "No se pudieron cargar las fechas de venta.",
          );
        }
      } finally {
        if (active) setLoading(false);
      }
    }

    void loadSellDates();
    return () => {
      active = false;
    };
  }, [showImportPage]);

  useEffect(() => {
    if (showImportPage || !selectedSellDateId) {
      setOrderCount(null);
      setLoadingOrderCount(false);
      setOrderCountError(null);
      return;
    }

    let active = true;
    setOrderCount(null);
    setLoadingOrderCount(true);
    setOrderCountError(null);

    async function loadOrderCount() {
      try {
      const count = await getOrderCountForSellDate(selectedSellDateId);
        if (active) setOrderCount(count);
      } catch (loadError) {
        if (active) {
          setOrderCountError(
            loadError instanceof Error
              ? loadError.message
              : "No se pudo cargar la cantidad de pedidos.",
          );
        }
      } finally {
        if (active) setLoadingOrderCount(false);
      }
    }

    void loadOrderCount();
    return () => {
      active = false;
    };
  }, [selectedSellDateId, showImportPage, ordersReloadKey]);

  useEffect(() => {
    if (showImportPage || !selectedSellDateId) {
      setMatchingOrders([]);
      setLoadingMatchingOrders(false);
      setMatchingOrdersError(null);
      return;
    }

    let active = true;
    setMatchingOrders([]);
    setLoadingMatchingOrders(true);
    setMatchingOrdersError(null);

    async function loadSellDateOrders() {
      try {
        const orders = await getSalesOrdersForSellDate(selectedSellDateId);
        if (active) {
          setMatchingOrders(orders);
          if (pendingOpenOrderId) {
            const createdOrder = orders.find((order) => order.id === pendingOpenOrderId);
            if (createdOrder) {
              setActiveOrderTab("payments");
              setSelectedOrder(createdOrder);
              setOrderCommentsDraft(createdOrder.comments ?? "");
              setOrderCommentsError(null);
              setOrderCommentsSaved(false);
              setPendingOpenOrderId(null);
            }
          }
        }
      } catch (loadError) {
        if (active) {
          setMatchingOrdersError(
            loadError instanceof Error
              ? loadError.message
              : "No se pudieron cargar los pedidos de esta fecha de venta.",
          );
        }
      } finally {
        if (active) setLoadingMatchingOrders(false);
      }
    }

    void loadSellDateOrders();
    return () => {
      active = false;
    };
  }, [selectedSellDateId, showImportPage, ordersReloadKey, pendingOpenOrderId]);

  useEffect(() => {
    setInventorySearch("");
    setInventoryResults([]);
    setInventorySearchSubmitted(false);
    setSelectedInventoryProduct(null);
    setNewProductQuantity("1");
    setAddProductError(null);
    if (!selectedOrderId) {
      setOrderProducts([]);
      setLoadingOrderProducts(false);
      setOrderProductsError(null);
      return;
    }

    let active = true;
    setOrderProducts([]);
      setQuantityInputs({});
    setLoadingOrderProducts(true);
    setOrderProductsError(null);
    const orderId = selectedOrderId;

    async function loadOrderProducts() {
      try {
        const products = await getSalesOrderProducts(orderId);
        if (active) {
          setOrderProducts(products);
      setQuantityInputs(
            Object.fromEntries(
              products.map((product) => [
                product.id,
                product.quantity === null ? "" : String(product.quantity),
              ]),
            ),
          );
        }
      } catch (loadError) {
        if (active) {
          setOrderProductsError(
            getErrorMessage(
              loadError,
              "No se pudieron cargar los productos de este pedido.",
            ),
          );
        }
      } finally {
        if (active) setLoadingOrderProducts(false);
      }
    }

    void loadOrderProducts();
    return () => {
      active = false;
    };
  }, [selectedOrderId]);

  useEffect(() => {
    if (!selectedOrderId) {
      setOrderPayments([]);
      setLoadingPayments(false);
      setPaymentsError(null);
      setPaymentActionError(null);
      setOverpaymentMessage(null);
      setPendingOverpayment(null);
      setOverpaymentDescription("");
      return;
    }

    let active = true;
    const orderId = selectedOrderId;
    setOrderPayments([]);
    setLoadingPayments(true);
    setPaymentsError(null);
    setPaymentActionError(null);
    setOverpaymentMessage(null);
    setPendingOverpayment(null);
    setOverpaymentDescription("");
    setNewPaymentAmount("");
    setNewPaymentType("");
    setNewPaymentDescription("");
    setNewPaymentDate(getLocalDateTimeInputValue());

    async function loadPayments() {
      try {
        const payments = await getOrderPayments(orderId);
        if (active) setOrderPayments(payments);
      } catch (loadError) {
        if (active) {
          setPaymentsError(
            getErrorMessage(loadError, "No se pudieron cargar los pagos."),
          );
        }
      } finally {
        if (active) setLoadingPayments(false);
      }
    }

    void loadPayments();
    return () => {
      active = false;
    };
  }, [selectedOrderId, paymentReloadRequest]);

  useEffect(() => {
    if (!selectedOrder) {
      setClientFavorBalance(null);
      setFavorBalanceDescription("");
      setLoadingFavorBalance(false);
      setEffectivePaidAmount(null);
      return;
    }

    let active = true;
    setClientFavorBalance(null);
    setFavorBalanceDescription("");
    setLoadingFavorBalance(true);
    void getFavorBalance(selectedOrder.clientId)
      .then((balance) => {
        if (active) setClientFavorBalance(balance);
      })
      .catch((balanceError) => {
        if (active) {
          setPaymentActionError(
            getErrorMessage(balanceError, "No se pudo cargar el saldo a favor del cliente."),
          );
        }
      })
      .finally(() => {
        if (active) setLoadingFavorBalance(false);
      });

    return () => {
      active = false;
    };
  }, [selectedOrderId]);

  function getSelectedChangeValue() {
    return sellDates.find(
      (sellDate) => String(sellDate.id) === selectedSellDateId,
    )?.change_value;
  }

  function updateOrderTotalInState(total: number | null) {
    if (!selectedOrder) return;
    setSelectedOrder((current) => (current ? { ...current, total } : current));
    setMatchingOrders((current) =>
      current.map((order) =>
        order.id === selectedOrder.id ? { ...order, total } : order,
      ),
    );
  }

  async function reconcileOrderStateAfterProductChange(orderId: string) {
    const updatedOrder = await getSalesOrderById(orderId);
    setSelectedOrder((current) => current ? {
      ...current,
      total: updatedOrder.total,
      payedCheck: updatedOrder.payedCheck,
    } : current);
    setMatchingOrders((current) => current.map((order) =>
      order.id === orderId
        ? { ...order, total: updatedOrder.total, payedCheck: updatedOrder.payedCheck }
        : order,
    ));
  }

  /** Using or saving favor balance also changes the available amount of other listed orders. */
  function refreshMatchingOrders() {
    void getSalesOrdersForSellDate(selectedSellDateId)
      .then((fresh) => {
        const freshById = new Map(fresh.map((order) => [order.id, order]));
        setMatchingOrders((current) => current.map((order) => freshById.get(order.id) ?? order));
      })
      .catch(() => undefined);
  }

  async function handleSaveOrderComments() {
    if (!selectedOrder) return;

    const comments = orderCommentsDraft.trim() ? orderCommentsDraft : null;
    setSavingOrderComments(true);
    setOrderCommentsError(null);
    setOrderCommentsSaved(false);
    try {
      await updateSalesOrderComments(selectedOrder.id, comments);
      setSelectedOrder((current) =>
        current ? { ...current, comments } : current,
      );
      setMatchingOrders((current) =>
        current.map((order) =>
          order.id === selectedOrder.id ? { ...order, comments } : order,
        ),
      );
      setOrderCommentsDraft(comments ?? "");
      setOrderCommentsSaved(true);
    } catch (saveError) {
      setOrderCommentsError(
        getErrorMessage(saveError, "No se pudieron actualizar los comentarios del pedido."),
      );
    } finally {
      setSavingOrderComments(false);
    }
  }

  async function handleToggleOrderPayedCheck(payedCheck: boolean) {
    if (!selectedOrder) return;
    setSavingOrderPayedCheck(true);
    setPaymentActionError(null);
    try {
      await updateSalesOrderPayedCheck(selectedOrder.id, payedCheck);
      setSelectedOrder((current) => current ? { ...current, payedCheck } : current);
      setMatchingOrders((current) => current.map((order) =>
        order.id === selectedOrder.id ? { ...order, payedCheck } : order,
      ));
      setPaymentReloadRequest((current) => current + 1);
      localStorage.setItem("conta-merca-order-updated", JSON.stringify({ orderId: selectedOrder.id, at: Date.now() }));
      const [payments, status] = await Promise.all([
        getOrderPayments(selectedOrder.id),
        getGeneratedFavorStatus(selectedOrder.id),
      ]);
      setOrderPayments(payments);
      setPendingOverpayment(status.pendingAmount > 0 ? status.pendingAmount : null);
      setGeneratedFavorAmount(status.creditedAmount + status.pendingAmount > 0
        ? Math.round((status.creditedAmount + status.pendingAmount) * 100) / 100
        : null);
      setEffectivePaidAmount(status.effectivePaid);
      const refreshedPaid = payments.reduce((sum, payment) => sum + payment.amount, 0);
      setMatchingOrders((current) => current.map((order) =>
        order.id === selectedOrder.id
          ? {
              ...order,
              payedCheck,
              payed: Math.round((refreshedPaid + Number.EPSILON) * 100) / 100,
            }
          : order,
      ));
    } catch (updateError) {
      setPaymentActionError(
        getErrorMessage(updateError, "No se pudo actualizar el estado de pago del pedido."),
      );
    } finally {
      setSavingOrderPayedCheck(false);
    }
  }

  function handleOrderTabKeyDown(
    event: ReactKeyboardEvent<HTMLButtonElement>,
    currentTab: OrderDetailsTab,
  ) {
    if (
      event.key !== "ArrowLeft" &&
      event.key !== "ArrowRight" &&
      event.key !== "Home" &&
      event.key !== "End"
    ) {
      return;
    }

    event.preventDefault();
    const tabs: OrderDetailsTab[] = ["payments", "products", "comments"];
    const currentIndex = tabs.indexOf(currentTab);
    const nextTab: OrderDetailsTab =
      event.key === "Home"
        ? "payments"
        : event.key === "End"
          ? "comments"
          : tabs[(currentIndex + (event.key === "ArrowRight" ? 1 : 2)) % 3]!;
    setActiveOrderTab(nextTab);
    if (nextTab === "payments") {
      paymentsTabRef.current?.focus();
    } else if (nextTab === "products") {
      productsTabRef.current?.focus();
    } else {
      commentsTabRef.current?.focus();
    }
  }

  async function handleConfirmPayment(payment: OrderPayment) {
    if (payment.confirmed) return;

    setConfirmingPaymentId(payment.id);
    setPaymentActionError(null);
    try {
      await confirmOrderPayment(payment.id);
      setOrderPayments((current) =>
        current.map((currentPayment) =>
          currentPayment.id === payment.id
            ? { ...currentPayment, confirmed: true }
            : currentPayment,
        ),
      );
    } catch (confirmError) {
      setPaymentActionError(
        getErrorMessage(confirmError, "No se pudo confirmar este pago."),
      );
    } finally {
      setConfirmingPaymentId(null);
    }
  }

  function openPaymentEdit(payment: OrderPayment) {
    if (
      payment.confirmed ||
      payment.centsAdjustment ||
      payment.type.trim().toUpperCase() === "SALDO A FAVOR APLICADO"
    ) {
      setPaymentActionError("Los pagos confirmados o generados por saldo a favor no se pueden editar.");
      return;
    }
    setEditingPayment(payment);
    setEditingPaymentAmount(String(payment.amount));
    setPaymentActionError(null);
  }

  async function handleUpdatePayment(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editingPayment) return;
    const amount = Number(editingPaymentAmount);
    if (!Number.isFinite(amount) || amount <= 0) {
      setPaymentActionError("Ingresa un monto de pago mayor que cero.");
      return;
    }
    setUpdatingPayment(true);
    setPaymentActionError(null);
    try {
      const updated = await updateOrderPayment(editingPayment.id, { amount });
      setOrderPayments((current) =>
        current.map((payment) => (payment.id === updated.id ? updated : payment)),
      );
      setEditingPayment(null);
      setPaymentReloadRequest((current) => current + 1);
      if (selectedOrder) {
        localStorage.setItem(
          "conta-merca-order-updated",
          JSON.stringify({ orderId: selectedOrder.id, at: Date.now() }),
        );
        void getGeneratedFavorStatus(selectedOrder.id)
          .then((status) => {
            setPendingOverpayment(status.pendingAmount > 0 ? status.pendingAmount : null);
            setGeneratedFavorAmount(
              status.creditedAmount + status.pendingAmount > 0
                ? Math.round((status.creditedAmount + status.pendingAmount) * 100) / 100
                : null,
            );
            setEffectivePaidAmount(status.effectivePaid);
          })
          .catch(() => undefined);
      }
    } catch (updateError) {
      setPaymentActionError(
        getErrorMessage(updateError, "No se pudo actualizar el pago."),
      );
    } finally {
      setUpdatingPayment(false);
    }
  }

  async function handleAddPayment(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedOrder) return;
    if (
      loadingOrderProducts ||
      orderProductsError ||
      orderProducts.length === 0 ||
      selectedOrder.total === null ||
      !Number.isFinite(selectedOrder.total) ||
      selectedOrder.total <= 0
    ) {
      setPaymentActionError(
        "No se pueden agregar pagos a un pedido sin productos o sin total.",
      );
      return;
    }

    const amount = Number(newPaymentAmount);
    if (!Number.isFinite(amount) || amount <= 0) {
      setPaymentActionError("Ingresa un monto de pago mayor que cero.");
      return;
    }
    if (Number.isNaN(new Date(newPaymentDate).getTime())) {
      setPaymentActionError("Ingresa una fecha de pago válida.");
      return;
    }
    if (!newPaymentAccount) {
      setPaymentActionError("Selecciona una cuenta bancaria para este pago.");
      return;
    }

    setCreatingPayment(true);
    setPaymentActionError(null);
    setOverpaymentMessage(null);
    try {
      const payment = await createOrderPayment(selectedOrder.id, {
        amount,
        type: newPaymentType,
        description: newPaymentDescription.trim() || null,
        date: newPaymentDate,
        account: newPaymentAccount,
      });
      setOrderPayments((current) =>
        [payment, ...current].sort((first, second) =>
          second.date.localeCompare(first.date),
        ),
      );
      setPaymentReloadRequest((current) => current + 1);
      localStorage.setItem("conta-merca-order-updated", JSON.stringify({ orderId: selectedOrder.id, at: Date.now() }));
      void getGeneratedFavorStatus(selectedOrder.id)
        .then((status) => {
          setPendingOverpayment(status.pendingAmount > 0 ? status.pendingAmount : null);
          setGeneratedFavorAmount(status.creditedAmount + status.pendingAmount > 0
            ? Math.round((status.creditedAmount + status.pendingAmount) * 100) / 100
            : null);
          setEffectivePaidAmount(status.effectivePaid);
        })
        .catch(() => undefined);
      setNewPaymentAmount("");
      setNewPaymentType("");
      setNewPaymentDescription("");
      setNewPaymentDate(getLocalDateTimeInputValue());
    } catch (addError) {
      setPaymentActionError(
        getErrorMessage(addError, "No se pudo agregar el pago."),
      );
    } finally {
      setCreatingPayment(false);
    }
  }

  async function handleSaveOverpaymentToFavorBalance() {
    if (!selectedOrder || pendingOverpayment === null) return;
    if (!overpaymentDescription.trim()) {
      setPaymentActionError("Agrega un comentario que explique el saldo a favor.");
      return;
    }

    setSavingOverpaymentToBalance(true);
    setPaymentActionError(null);
    try {
      const generatedAmount = amountLeft !== null && amountLeft < 0
        ? Math.round(-amountLeft * 100) / 100
        : pendingOverpayment;
      const result = await syncGeneratedFavorBalance(
        selectedOrder.id,
        selectedOrder.clientId,
        generatedAmount,
        overpaymentDescription.trim() || null,
      );
      setClientFavorBalance(result.clientBalance);
      refreshMatchingOrders();
      setOverpaymentMessage(result.creditedAmount > 0
        ? `Se agregaron ${formatMoney(result.creditedAmount)} MXN al saldo a favor de ${selectedOrder.clientName ?? "el cliente"}.`
        : "No hay excedente confirmado pendiente de registrar.");
      if (result.creditedAmount <= 0) {
        const status = await getGeneratedFavorStatus(selectedOrder.id);
        setPendingOverpayment(status.pendingAmount > 0 ? status.pendingAmount : null);
        setGeneratedFavorAmount(status.creditedAmount + status.pendingAmount > 0
          ? Math.round((status.creditedAmount + status.pendingAmount) * 100) / 100
          : null);
        setEffectivePaidAmount(status.effectivePaid);
      } else {
        const status = await getGeneratedFavorStatus(selectedOrder.id);
        setPendingOverpayment(status.pendingAmount > 0 ? status.pendingAmount : null);
        setGeneratedFavorAmount(status.creditedAmount + status.pendingAmount > 0
          ? Math.round((status.creditedAmount + status.pendingAmount) * 100) / 100
          : null);
        setEffectivePaidAmount(status.effectivePaid);
      }
      setOverpaymentDescription("");
    } catch (balanceError) {
      setPaymentActionError(
        getErrorMessage(balanceError, "No se pudo guardar el excedente en el saldo a favor del cliente."),
      );
    } finally {
      setSavingOverpaymentToBalance(false);
    }
  }

  async function handleApplyFavorBalance() {
    if (
      !selectedOrder ||
      clientFavorBalance === null ||
      favorBalanceToApply <= 0
    ) {
      return;
    }

    setApplyingFavorBalance(true);
    setPaymentActionError(null);
    try {
      const applied = await backendRequest<{
        paymentId: string;
        clientBalance: number;
      }>(`/api/orders/${encodeURIComponent(selectedOrder.id)}/apply-favor`, {
        method: "POST",
        body: JSON.stringify({
          amount: favorBalanceToApply,
          description: favorBalanceDescription.trim() || null,
          date: getLocalDateTimeInputValue(),
          accountId: newPaymentAccount || null,
        }),
      });
      const payment = await getOrderPayments(selectedOrder.id).then((payments) =>
        payments.find((item) => item.id === applied.paymentId),
      );
      if (!payment) throw new Error("El pago aplicado no pudo recargarse.");
      setOrderPayments((current) =>
        [payment, ...current].sort((first, second) =>
          second.date.localeCompare(first.date),
        ),
      );
      setClientFavorBalance(applied.clientBalance);
      refreshMatchingOrders();
      const status = await getGeneratedFavorStatus(selectedOrder.id);
      setEffectivePaidAmount(status.effectivePaid);
      setPendingOverpayment(status.pendingAmount > 0 ? status.pendingAmount : null);
      setGeneratedFavorAmount(status.creditedAmount + status.pendingAmount > 0
        ? Math.round((status.creditedAmount + status.pendingAmount) * 100) / 100
        : null);
      setFavorBalanceDescription("");
    } catch (addError) {
      setPaymentActionError(
        getErrorMessage(addError, "No se pudo aplicar el saldo a favor del cliente."),
      );
    } finally {
      setApplyingFavorBalance(false);
    }
  }

  async function handleCreateOrderScreenshot(options?: {
    showPendingBalance?: boolean;
    showLatestFavorApplied?: boolean;
    showGeneratedFavor?: boolean;
  }) {
    if (!selectedOrder) return;
    if (loadingPayments) {
      setOrderScreenshotError("Espera a que se carguen los pagos antes de crear la imagen.");
      return;
    }
    if (paymentsError) {
      setOrderScreenshotError("No se pudieron cargar los pagos del pedido.");
      return;
    }
    if (loadingFavorBalance) {
      setOrderScreenshotError("Espera a que se cargue el saldo a favor del cliente antes de crear la imagen.");
      return;
    }
    if (clientFavorBalance === null) {
      setOrderScreenshotError("No se pudo verificar el saldo a favor del cliente.");
      return;
    }

    const sellDate = sellDates.find(
      (date) => String(date.id) === selectedSellDateId,
    );
    if (!sellDate) {
      setOrderScreenshotError("No se encontró la fecha de venta de este pedido.");
      return;
    }

    setOrderScreenshotError(null);
    setOrderScreenshotCopyMessage(null);
    const hasRealMoneyPayment = visibleOrderPayments.some(
      (payment) =>
        payment.type.trim().toLocaleUpperCase("es-MX") !== "SALDO A FAVOR APLICADO",
    );
    const showPendingBalance =
      options?.showPendingBalance ?? (options ? showScreenshotPendingBalance : false);
    const showLatestFavorApplied =
      options?.showLatestFavorApplied ??
      (options ? showScreenshotLatestFavorApplied : !hasRealMoneyPayment);
    const showGeneratedFavor =
      options?.showGeneratedFavor ??
      (options ? showScreenshotGeneratedFavor : clientFavorBalance > 0);
    setShowScreenshotPendingBalance(showPendingBalance);
    setShowScreenshotLatestFavorApplied(showLatestFavorApplied);
    setShowScreenshotGeneratedFavor(showGeneratedFavor);
    try {
      const blob = await createOrderScreenshot({
        clientName: selectedOrder.clientName ?? "",
        internalNumber: selectedOrder.internalNumber,
        sellDate: sellDate.date,
        changeValue: sellDate.change_value,
        total: selectedOrder.total ?? Number.NaN,
        payedCheck: selectedOrder.payedCheck,
        payments: visibleOrderPayments.map(({ amount, date, type, description }) => ({
          amount,
          date,
          type,
          description,
        })),
        favorBalance: clientFavorBalance,
        products: orderProducts,
        showPendingBalance,
        showLatestFavorApplied,
        showGeneratedFavor,
      });
      setOrderScreenshot({ blob, url: URL.createObjectURL(blob) });
    } catch (screenshotError) {
      setOrderScreenshotError(
        getErrorMessage(screenshotError, "No se pudo crear la imagen del pedido."),
      );
    }
  }

  async function handleCopyOrderScreenshot() {
    if (!orderScreenshot) return;
    setOrderScreenshotCopyMessage(null);
    try {
      if (!navigator.clipboard?.write || typeof ClipboardItem === "undefined") {
        throw new Error("Este navegador no permite copiar imágenes.");
      }
      await navigator.clipboard.write([
        new ClipboardItem({ "image/png": orderScreenshot.blob }),
      ]);
      setOrderScreenshotCopyMessage({
        kind: "success",
        text: "Imagen copiada. Pégala en el chat del cliente.",
      });
    } catch (copyError) {
      setOrderScreenshotCopyMessage({
        kind: "error",
        text: getErrorMessage(copyError, "No se pudo copiar la imagen del pedido."),
      });
    }
  }

  async function handleCreateImpaymentsReport() {
    const sellDate = sellDates.find((date) => String(date.id) === selectedSellDateId);
    if (!sellDate) {
      setImpaymentsReportError("No se encontró la fecha de venta seleccionada.");
      return;
    }
    if (loadingMatchingOrders || matchingOrdersError) {
      setImpaymentsReportError("Espera a que se carguen los pedidos para crear el reporte.");
      return;
    }

    setGeneratingImpaymentsReport(true);
    setImpaymentsReportError(null);
    setImpaymentsReportMessage(null);
    setImpaymentsPdfPath(null);
    try {
      // Reloaded because the favor balance may have just been used in another order.
      const currentOrders = await getSalesOrdersForSellDate(selectedSellDateId);
      const orders = currentOrders.flatMap((order) => {
        const row = {
          internalNumber: order.internalNumber,
          clientName: order.clientName ?? "Cliente desconocido",
          comment: order.comments,
        };
        const rows: ImpaymentReportRow[] = [];
        const status = getOrderPaymentStatus(order);
        if (order.total !== null && status !== "paid") {
          const balance = status === "unpaid"
            ? -order.total
            : Math.round((order.total - getEffectivePaid(order)) * 100) / 100;
          rows.push({ ...row, balance, status });
        }
        if (order.favorAvailable > 0) {
          rows.push({ ...row, balance: order.favorAvailable, status: "favor" });
        }
        return rows;
      });
      const report = await createImpaymentsReport({ sellDate: sellDate.date, orders });
      setImpaymentsReport({
        ...report,
        url: URL.createObjectURL(report.blob),
      });
    } catch (reportError) {
      setImpaymentsReportError(getErrorMessage(reportError, "No se pudo crear el reporte de impagos."));
    } finally {
      setGeneratingImpaymentsReport(false);
    }
  }

  async function handleCopyOrdersAsExcel() {
    if (!matchingOrders.length) return;
    setCopyOrdersMessage(null);
    try {
      const selectedSellDate = sellDates.find(
        (sellDate) => String(sellDate.id) === selectedSellDateId,
      );
      if (!selectedSellDate) throw new Error("No se encontró la fecha de venta seleccionada.");

      const orderProducts = await Promise.all(
        matchingOrders.map(async (order) => ({
          order,
          products: await getSalesOrderProducts(order.id),
        })),
      );
      await copyOrdersAsExcel(orderProducts.map(({ order, products }) => ({
        internalNumber: order.internalNumber,
        clientName: order.clientName,
        products,
      })), selectedSellDate.date);
      setCopyOrdersMessage("Pedidos copiados. Pégalos en Excel.");
    } catch (copyError) {
      setCopyOrdersMessage(getErrorMessage(copyError, "No se pudieron copiar los pedidos."));
    }
  }

  async function handleCopySelectedOrderAsExcel() {
    if (!selectedOrder) return;
    setSingleOrderCopyMessage(null);
    setSingleOrderCopyError(null);
    const selectedSellDate = sellDates.find(
      (sellDate) => String(sellDate.id) === selectedSellDateId,
    );
    if (!selectedSellDate) {
      setSingleOrderCopyError("No se encontró la fecha de venta seleccionada.");
      return;
    }
    try {
      await copyOrdersAsExcel([{
        internalNumber: selectedOrder.internalNumber,
        clientName: selectedOrder.clientName,
        products: orderProducts,
      }], selectedSellDate.date);
      setSingleOrderCopyMessage("Pedido copiado. Pégalo en Excel.");
    } catch (copyError) {
      setSingleOrderCopyError(getErrorMessage(copyError, "No se pudo copiar el pedido."));
    }
  }

  async function handleCopyImpaymentsReport() {
    if (!impaymentsReport) return;
    setImpaymentsReportMessage(null);
    setImpaymentsReportError(null);
    try {
      if (!navigator.clipboard?.write || typeof ClipboardItem === "undefined") {
        throw new Error("Este navegador no permite copiar imágenes.");
      }
      await navigator.clipboard.write([
        new ClipboardItem({ "image/png": impaymentsReport.blob }),
      ]);
      setImpaymentsReportMessage("Imagen copiada. Puedes pegarla en el chat.");
    } catch (copyError) {
      setImpaymentsReportError(getErrorMessage(copyError, "No se pudo copiar la imagen del reporte."));
    }
  }

  async function handleSaveImpaymentsPdf() {
    if (!impaymentsReport) return;
    setSavingImpaymentsPdf(true);
    setImpaymentsReportError(null);
    setImpaymentsReportMessage(null);
    setImpaymentsPdfPath(null);
    try {
      const sellDateValue = sellDates.find((date) => String(date.id) === selectedSellDateId)?.date;
      const datePart = (sellDateValue ? new Date(sellDateValue) : new Date())
        .toISOString().slice(0, 10);
      const fileName = `impagos-${datePart}.pdf`;
      try {
        const path = await invoke<string>("save_impayments_pdf", {
          fileName,
          pdfBytes: Array.from(impaymentsReport.pdfBytes),
        });
        setImpaymentsPdfPath(path);
        setImpaymentsReportMessage(`PDF guardado en: ${path}`);
        return;
      } catch {
        const pdfBuffer = new ArrayBuffer(impaymentsReport.pdfBytes.byteLength);
        new Uint8Array(pdfBuffer).set(impaymentsReport.pdfBytes);
        const downloadUrl = URL.createObjectURL(
          new Blob([pdfBuffer], { type: "application/pdf" }),
        );
        const downloadLink = document.createElement("a");
        downloadLink.href = downloadUrl;
        downloadLink.download = fileName;
        document.body.appendChild(downloadLink);
        downloadLink.click();
        downloadLink.remove();
        window.setTimeout(() => URL.revokeObjectURL(downloadUrl), 1000);
        const folderPath = await downloadDir();
        const downloadedPath = await join(folderPath, fileName);
        setImpaymentsPdfPath(downloadedPath);
        setImpaymentsReportMessage(
          `Se inició la descarga de ${fileName} en ${folderPath}.`,
        );
      }
    } catch (saveError) {
      setImpaymentsReportError(getErrorMessage(saveError, "No se pudo guardar el PDF en Descargas."));
    } finally {
      setSavingImpaymentsPdf(false);
    }
  }

  async function handleRevealImpaymentsPdf() {
    if (!impaymentsPdfPath) return;
    try {
      await revealItemInDir(impaymentsPdfPath);
    } catch (revealError) {
      setImpaymentsReportError(getErrorMessage(revealError, "No se pudo abrir la carpeta del PDF."));
    }
  }

  async function handleDeleteProduct(product: SalesOrderProduct) {
    if (!selectedOrder) return;
    if (
      !window.confirm(
        `¿Eliminar ${product.productName ?? "este producto"} del pedido ${selectedOrder.internalNumber ?? selectedOrder.id}?`,
      )
    ) {
      return;
    }

    setDeletingProductId(product.id);
    setDeleteProductError(null);
    try {
      await deleteSalesOrderProduct(product.id);
      await reconcileOrderStateAfterProductChange(selectedOrder.id);
      const remainingProducts = orderProducts.filter(
        (currentProduct) => currentProduct.id !== product.id,
      );
      const updatedTotal = getOrderTotal(
        remainingProducts,
        getSelectedChangeValue(),
      );
      setOrderProducts(remainingProducts);
      setQuantityInputs((current) => {
        const next = { ...current };
        delete next[product.id];
        return next;
      });
      updateOrderTotalInState(updatedTotal);
      setPaymentReloadRequest((current) => current + 1);
      localStorage.setItem("conta-merca-order-updated", JSON.stringify({ orderId: selectedOrder.id, at: Date.now() }));
      void getGeneratedFavorStatus(selectedOrder.id)
        .then((status) => {
          setPendingOverpayment(status.pendingAmount > 0 ? status.pendingAmount : null);
          setGeneratedFavorAmount(status.creditedAmount + status.pendingAmount > 0
            ? Math.round((status.creditedAmount + status.pendingAmount) * 100) / 100
            : null);
          setEffectivePaidAmount(status.effectivePaid);
        })
        .catch(() => undefined);
    } catch (deleteError) {
      setDeleteProductError(
        getErrorMessage(deleteError, "No se pudo eliminar este producto."),
      );
    } finally {
      setDeletingProductId(null);
    }
  }

  async function handleUpdateProductQuantity(
    product: SalesOrderProduct,
  ) {
    if (!selectedOrder) return;
    const quantity = Number(quantityInputs[product.id]);
    if (!Number.isInteger(quantity) || quantity < 0) {
      setQuantityUpdateError("Ingresa una cantidad entera no negativa.");
      return;
    }

    setUpdatingProductId(product.id);
    setQuantityUpdateError(null);
    try {
      await updateSalesOrderProductQuantity(product.id, quantity);
      await reconcileOrderStateAfterProductChange(selectedOrder.id);
      const updatedProducts = orderProducts.map((currentProduct) =>
        currentProduct.id === product.id
          ? { ...currentProduct, quantity }
          : currentProduct,
      );
      setOrderProducts(updatedProducts);
      setQuantityInputs((current) => ({
        ...current,
        [product.id]: String(quantity),
      }));
      updateOrderTotalInState(
        getOrderTotal(updatedProducts, getSelectedChangeValue()),
      );
      localStorage.setItem("conta-merca-order-updated", JSON.stringify({ orderId: selectedOrder.id, at: Date.now() }));
      void getGeneratedFavorStatus(selectedOrder.id)
        .then((status) => {
          setPendingOverpayment(status.pendingAmount > 0 ? status.pendingAmount : null);
          setGeneratedFavorAmount(status.creditedAmount + status.pendingAmount > 0
            ? Math.round((status.creditedAmount + status.pendingAmount) * 100) / 100
            : null);
          setEffectivePaidAmount(status.effectivePaid);
        })
        .catch(() => undefined);
    } catch (updateError) {
      setQuantityUpdateError(
        getErrorMessage(updateError, "No se pudo actualizar la cantidad del producto."),
      );
    } finally {
      setUpdatingProductId(null);
    }
  }

  async function handleUpdateProductStatus(
    product: SalesOrderProduct,
    status: "NORMAL" | "CANCELADO" | "ACTUALIZADO",
  ) {
    setUpdatingStatusId(product.id);
    setStatusUpdateError(null);
    try {
      await updateSalesOrderProductStatus(product.id, status);
      setOrderProducts((current) =>
        current.map((currentProduct) =>
          currentProduct.id === product.id
            ? { ...currentProduct, status }
            : currentProduct,
        ),
      );
      if (selectedOrder) {
        localStorage.setItem(
          "conta-merca-order-updated",
          JSON.stringify({ orderId: selectedOrder.id, at: Date.now() }),
        );
      }
    } catch (updateError) {
      setStatusUpdateError(
        getErrorMessage(updateError, "No se pudo actualizar el estado del producto."),
      );
    } finally {
      setUpdatingStatusId(null);
    }
  }

  async function handleInventorySearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const query = inventorySearch.trim();
    setSelectedInventoryProduct(null);
    setInventoryResults([]);
    if (!query) return;
    setInventorySearchSubmitted(true);

    setSearchingInventory(true);
    setAddProductError(null);
    try {
      const products = await getProducts();
      const normalizedQuery = query.toLocaleLowerCase();
      setInventoryResults(products.filter((product) => product.name.toLocaleLowerCase().includes(normalizedQuery)));
    } catch (searchError) {
      setAddProductError(getErrorMessage(searchError, "No se pudo buscar en el inventario."));
    } finally {
      setSearchingInventory(false);
    }
  }

  async function handleAddProduct() {
    if (!selectedOrder || !selectedInventoryProduct) return;

    const quantity = Number(newProductQuantity);
    if (!Number.isInteger(quantity) || quantity < 0) {
      setAddProductError("Ingresa una cantidad entera no negativa.");
      return;
    }

    setAddingProduct(true);
    setAddProductError(null);
    try {
      const createdProduct = await createSalesOrderProduct(
        selectedOrder.id,
        selectedInventoryProduct.name,
        quantity,
        selectedInventoryProduct.unit_price,
      );
      await reconcileOrderStateAfterProductChange(selectedOrder.id);
      const updatedProducts = [...orderProducts, createdProduct];
      setOrderProducts(updatedProducts);
      setQuantityInputs((current) => ({
        ...current,
        [createdProduct.id]: String(createdProduct.quantity ?? quantity),
      }));
      updateOrderTotalInState(
        getOrderTotal(updatedProducts, getSelectedChangeValue()),
      );
      localStorage.setItem("conta-merca-order-updated", JSON.stringify({ orderId: selectedOrder.id, at: Date.now() }));
      setPaymentReloadRequest((current) => current + 1);
      void getGeneratedFavorStatus(selectedOrder.id)
        .then((status) => {
          setPendingOverpayment(status.pendingAmount > 0 ? status.pendingAmount : null);
          setGeneratedFavorAmount(status.creditedAmount + status.pendingAmount > 0
            ? Math.round((status.creditedAmount + status.pendingAmount) * 100) / 100
            : null);
        })
        .catch(() => undefined);
      setPaymentReloadRequest((current) => current + 1);
      setSelectedInventoryProduct(null);
      setInventoryResults([]);
      setInventorySearch("");
      setInventorySearchSubmitted(false);
      setNewProductQuantity("1");
    } catch (addError) {
      setAddProductError(
        getErrorMessage(addError, "No se pudo agregar el producto a este pedido."),
      );
    } finally {
      setAddingProduct(false);
    }
  }

  const productMutationInProgress =
    addingProduct ||
    deletingProductId !== null ||
    updatingProductId !== null ||
    updatingStatusId !== null;
  const paymentMutationInProgress =
    creatingPayment ||
    applyingFavorBalance ||
    savingOverpaymentToBalance ||
    savingOrderPayedCheck ||
    confirmingPaymentId !== null;
  const totalPaid =
    loadingPayments || paymentsError !== null
      ? null
      : orderPayments.reduce(
          (total, payment) => total + payment.amount,
          0,
        );
  const validTotalPaid =
    totalPaid !== null && Number.isFinite(totalPaid)
      ? Math.round((totalPaid + Number.EPSILON) * 100) / 100
      : null;
  const moneyPaid =
    loadingPayments || paymentsError !== null
      ? null
      : Math.round(
          (orderPayments
            .filter((payment) => payment.type.trim().toUpperCase() !== "SALDO A FAVOR APLICADO")
            .reduce((total, payment) => total + payment.amount, 0) + Number.EPSILON) * 100,
        ) / 100;
  const favorPaid =
    loadingPayments || paymentsError !== null
      ? null
      : Math.round(
          (orderPayments
            .filter((payment) => payment.type.trim().toUpperCase() === "SALDO A FAVOR APLICADO")
            .reduce((total, payment) => total + payment.amount, 0) + Number.EPSILON) * 100,
        ) / 100;
  const visibleOrderPayments = orderPayments.filter(
    (payment) => !payment.centsAdjustment,
  );
  const amountLeft =
    selectedOrder?.total !== null &&
    selectedOrder?.total !== undefined &&
    validTotalPaid !== null
      ? Math.round(
          (selectedOrder.total -
            (effectivePaidAmount ?? validTotalPaid)) *
            100,
        ) / 100
      : null;

  useEffect(() => {
    if (!selectedOrder || loadingPayments || paymentsError !== null) {
      setPendingOverpayment(null);
      return;
    }
    let active = true;
    void getGeneratedFavorStatus(selectedOrder.id)
      .then((status) => {
        if (active) {
          setPendingOverpayment(status.pendingAmount > 0 ? status.pendingAmount : null);
          setGeneratedFavorAmount(status.creditedAmount + status.pendingAmount > 0
            ? Math.round((status.creditedAmount + status.pendingAmount) * 100) / 100
            : null);
          setEffectivePaidAmount(status.effectivePaid);
        }
      })
      .catch(() => {
        if (active) setPendingOverpayment(null);
      });
    return () => { active = false; };
  }, [selectedOrderId, amountLeft, loadingPayments, paymentsError, paymentReloadRequest]);

  const favorBalanceToApply =
    clientFavorBalance !== null && amountLeft !== null
      ? Math.round(
          Math.min(clientFavorBalance, Math.max(amountLeft, 0)) * 100,
        ) / 100
      : 0;
  const remainingFavorBalance =
    clientFavorBalance === null
      ? 0
      : Math.round((clientFavorBalance - favorBalanceToApply) * 100) / 100;
  const isOrderFullyPaid =
    selectedOrder !== null &&
    (
      selectedOrder.payedCheck ||
      (
        selectedOrder.total !== null &&
        selectedOrder.total > 0 &&
        amountLeft !== null &&
        amountLeft <= 0 &&
        effectivePaidAmount !== null &&
        effectivePaidAmount >= selectedOrder.total &&
        pendingOverpayment === null &&
        !loadingPayments &&
        paymentsError === null
      )
    );
  const canMarkOrderAsPaid =
    selectedOrder !== null &&
    !selectedOrder.payedCheck &&
    amountLeft !== null &&
    amountLeft > 0 &&
    amountLeft <= 1;
  const clientFilteredOrders = matchingOrders.filter((order) =>
    (order.clientName ?? "")
      .toLocaleLowerCase()
      .includes(clientSearchTerm.trim().toLocaleLowerCase()),
  );
  const filteredMatchingOrders = clientFilteredOrders.filter(
    (order) => matchesOrderPaymentFilter(order, orderPaymentFilter),
  );
  const selectedChangeValue = getSelectedChangeValue();

  async function handleCreateSellDate(date: string, changeValue: number) {
    setSellDateSubmitting(true);
    setSellDateSubmitError(null);
    try {
      const created = await createSellDate(date, changeValue);
      setSellDates((current) => includeSellDate([created, ...current], String(created.id)));
      setSelectedSellDateId(String(created.id));
      setSellDateDialogOpen(false);
    } catch (createError) {
      setSellDateSubmitError(getErrorMessage(createError, "No se pudo registrar la fecha de venta."));
    } finally { setSellDateSubmitting(false); }
  }

  async function handleCreateEmptyOrder(clientId: string) {
    if (!selectedSellDateId) return;
    setEmptyOrderSubmitting(true);
    setEmptyOrderError(null);
    try {
      const orderId = await createEmptySalesOrder(clientId, selectedSellDateId);
      setEmptyOrderOpen(false);
      setPendingOpenOrderId(orderId);
      setOrdersReloadKey((current) => current + 1);
      const refreshedOrders = await getSalesOrdersForSellDate(selectedSellDateId);
      setMatchingOrders(refreshedOrders);
      const createdOrder = refreshedOrders.find((order) => order.id === orderId);
      if (createdOrder) {
        setActiveOrderTab("payments");
        setSelectedOrder(createdOrder);
        setOrderCommentsDraft(createdOrder.comments ?? "");
        setOrderCommentsError(null);
        setOrderCommentsSaved(false);
        setPendingOpenOrderId(null);
      }
    } catch (createError) {
      setEmptyOrderError(getErrorMessage(createError, "No se pudo crear el pedido."));
    } finally { setEmptyOrderSubmitting(false); }
  }

  const isNewestSelected =
    selectedSellDateId !== "" &&
    selectedSellDateId === String(sellDates[0]?.id ?? "");
  const headerContent = showImportPage ? (
    <button
      type="button"
      className="ghost sales-back-button"
      onClick={() => setShowImportPage(false)}
    >
      Volver a Ventas
    </button>
  ) : selectedOrder ? (
    <button
      type="button"
      className="ghost sales-back-button"
      disabled={paymentMutationInProgress || savingOrderComments}
      onClick={() => {
        if (validTotalPaid !== null) {
          setMatchingOrders((current) =>
            current.map((order) =>
              order.id === selectedOrder.id
                ? { ...order, payed: validTotalPaid }
                : order,
            ),
          );
        }
        setSelectedOrder(null);
        setOrderScreenshot(null);
        setOrderCommentsError(null);
        setOrderCommentsSaved(false);
      }}
    >
      <span aria-hidden="true">←</span> Volver a Ventas
    </button>
  ) : (
    <div className="sales-topbar-controls">
      {sellDates.length > 0 && (
        <label className="sales-date-field">
          <span className="sales-date-label">Fecha de venta</span>
          <span className={`sales-date-control ${isNewestSelected ? "newest" : "older"}`}>
            <svg aria-hidden="true" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
              <rect x="3" y="5" width="18" height="16" rx="3" />
              <path d="M3 10h18M8 3v4M16 3v4" />
            </svg>
            <select
              className="sales-date-combobox"
              value={selectedSellDateId}
              onChange={(event) => setSelectedSellDateId(event.target.value)}
            >
              {sellDates.map((date) => (
                <option key={String(date.id)} value={String(date.id)}>
                  {formatDate(date.date)}
                </option>
              ))}
            </select>
            <svg aria-hidden="true" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="m6 9 6 6 6-6" />
            </svg>
          </span>
        </label>
      )}
      <div className="sales-topbar-buttons">
        <button
          type="button"
          disabled={loading}
          onClick={() => { setSellDateSubmitError(null); setSellDateDialogOpen(true); }}
        >
          <svg aria-hidden="true" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M12 5v14M5 12h14" />
          </svg>
          Agregar nueva fecha
        </button>
        <button
          type="button"
          className="ghost"
          disabled={loading || loadingMatchingOrders || Boolean(matchingOrdersError) || matchingOrders.length === 0}
          onClick={() => void handleCopyOrdersAsExcel()}
        >
          <svg aria-hidden="true" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
            <rect x="3" y="4" width="18" height="16" rx="2" />
            <path d="M3 10h18M3 15h18M9 4v16" />
          </svg>
          Copy as Excel
        </button>
      </div>
    </div>
  );

  return (
    <AppShell title="Ventas" headerContent={headerContent}>
      {bulkNotice && <p className="banner sales-bulk-notice" role="status">{bulkNotice}<button type="button" className="ghost" onClick={() => setBulkNotice(null)}>Cerrar</button></p>}
      {showImportPage ? (
        <TestPage embedded onComplete={() => setShowImportPage(false)} />
      ) : selectedOrder ? (
        <section
          className="content-card order-details-page"
          aria-labelledby="sales-order-details-title"
        >
          <div className="content-card-header">
            <div>
              <p className="eyebrow">Ventas</p>
              <h2 id="sales-order-details-title">Resumen del pedido</h2>
            </div>
            <div className="order-resume-actions">
            <button
              type="button"
              className="order-screenshot-button"
              onClick={() => void handleCreateOrderScreenshot()}
              disabled={
                loadingOrderProducts ||
                loadingPayments ||
                loadingFavorBalance ||
                orderProductsError !== null ||
                orderProducts.length === 0
              }
            >
              <svg
                aria-hidden="true"
                viewBox="0 0 24 24"
                width="20"
                height="20"
                fill="none"
              >
                <rect
                  x="3"
                  y="5"
                  width="18"
                  height="14"
                  rx="2"
                  stroke="currentColor"
                  strokeWidth="1.8"
                />
                <circle
                  cx="12"
                  cy="12"
                  r="3.5"
                  stroke="currentColor"
                  strokeWidth="1.8"
                />
              </svg>
              Crear imagen del pedido
            </button>
            <button
              type="button"
              className="ghost"
              onClick={() => void handleCopySelectedOrderAsExcel()}
              disabled={loadingOrderProducts || orderProductsError !== null}
            >
              Copy as Excel
            </button>
            </div>
          </div>
          <div className="order-details-content">
            {singleOrderCopyMessage && (
              <p className="banner" role="status">{singleOrderCopyMessage}</p>
            )}
            {singleOrderCopyError && (
              <p className="error" role="alert">{singleOrderCopyError}</p>
            )}
            {orderScreenshotError && (
              <p className="error" role="alert">
                {orderScreenshotError}
              </p>
            )}
            <div className="order-details-summary">
              <div>
                <span>Cliente</span>
                <strong>{selectedOrder.clientName ?? "Cliente desconocido"}</strong>
              </div>
              <div>
                <span>Número interno</span>
                <strong>{selectedOrder.internalNumber ?? "—"}</strong>
              </div>
              <div>
                <span>Subtotal (USD)</span>
                <strong>
                  {loadingOrderProducts
                    ? "Cargando…"
                    : orderProductsError
                      ? "No disponible"
                      : formatMoney(getOrderSubtotal(orderProducts))}
                </strong>
              </div>
              <div className={isOrderFullyPaid ? "order-total-paid" : undefined}>
                <span>Total (MXN)</span>
                <strong>{formatMoney(selectedOrder.total)}</strong>
              </div>
            </div>

          </div>
          <div className="order-tabs" role="tablist" aria-label="Secciones del pedido">
            <button
              ref={paymentsTabRef}
              id="order-payments-tab"
              type="button"
              role="tab"
              className={`order-tab ${activeOrderTab === "payments" ? "active" : ""}`}
              aria-selected={activeOrderTab === "payments"}
              aria-controls="order-payments-panel"
              tabIndex={activeOrderTab === "payments" ? 0 : -1}
              onClick={() => setActiveOrderTab("payments")}
              onKeyDown={(event) =>
                handleOrderTabKeyDown(event, "payments")
              }
            >
              Pagos
            </button>
            <button
              ref={productsTabRef}
              id="order-products-tab"
              type="button"
              role="tab"
              className={`order-tab ${activeOrderTab === "products" ? "active" : ""}`}
              aria-selected={activeOrderTab === "products"}
              aria-controls="order-products-panel"
              tabIndex={activeOrderTab === "products" ? 0 : -1}
              onClick={() => setActiveOrderTab("products")}
              onKeyDown={(event) =>
                handleOrderTabKeyDown(event, "products")
              }
            >
              Productos
            </button>
            <button
              ref={commentsTabRef}
              id="order-comments-tab"
              type="button"
              role="tab"
              className={`order-tab ${activeOrderTab === "comments" ? "active" : ""}`}
              aria-selected={activeOrderTab === "comments"}
              aria-controls="order-comments-panel"
              tabIndex={activeOrderTab === "comments" ? 0 : -1}
              onClick={() => setActiveOrderTab("comments")}
              onKeyDown={(event) =>
                handleOrderTabKeyDown(event, "comments")
              }
            >
              Comentarios
              {getCommentLineCount(selectedOrder.comments) > 0 && (
                <> ({getCommentLineCount(selectedOrder.comments)})</>
              )}
            </button>
          </div>
          <section
            id="order-payments-panel"
            className="order-tab-panel order-payments-panel"
            role="tabpanel"
            aria-labelledby="order-payments-tab"
            hidden={activeOrderTab !== "payments"}
          >
            <div className="payments-summary" aria-live="polite">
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
                <span>Saldo pendiente (MXN)</span>
                <div className="payments-balance-line">
                  <strong>{formatMoney(amountLeft)}</strong>
                  {amountLeft !== null && amountLeft > 0 && (
                    <CopyPendingBalanceButton
                      key={`${selectedOrder.id}-${amountLeft}`}
                      amount={amountLeft}
                    />
                  )}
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
              {isOrderFullyPaid && (
                <span className="payment-paid-status" role="status">
                  Pedido pagado
                </span>
              )}
            </div>
            <p className="payments-summary-note">
              Todos los pagos registrados cuentan para el saldo. La confirmación no cambia el importe pagado.
            </p>
            {canMarkOrderAsPaid && (
              <label className="order-paid-check">
                <input
                  type="checkbox"
                  checked={selectedOrder.payedCheck}
                  onChange={(event) => void handleToggleOrderPayedCheck(event.target.checked)}
                  disabled={savingOrderPayedCheck}
                />
                <span>
                  {savingOrderPayedCheck ? "Guardando estado…" : "Marcar pedido como pagado"}
                  <small>Úsalo cuando solo falten centavos por registrar.</small>
                </span>
              </label>
            )}

            {loadingPayments ? (
              <p className="table-message" role="status">
                Cargando pagos…
              </p>
            ) : paymentsError ? (
              <div className="payments-load-error">
                <p className="table-message error" role="alert">
                  {paymentsError}
                </p>
                <button
                  type="button"
                  className="ghost"
                  onClick={() => setPaymentReloadRequest((current) => current + 1)}
                >
                  Reintentar
                </button>
              </div>
            ) : visibleOrderPayments.length === 0 ? (
              <p className="table-message">No hay pagos registrados para este pedido.</p>
            ) : (
              <div className="spreadsheet-wrap">
                <table className="spreadsheet-table order-payments-table">
                  <thead>
                    <tr>
                      <th scope="col">Fecha</th>
                      <th scope="col">Monto (MXN)</th>
                      <th scope="col">Tipo</th>
                      <th scope="col">Cuenta</th>
                      <th scope="col">Descripción</th>
                      <th scope="col">Estado</th>
                      <th scope="col">Acciones</th>
                    </tr>
                  </thead>
                  <tbody>
                    {visibleOrderPayments.map((payment) => (
                      <tr
                        key={payment.id}
                        className={
                          payment.confirmed ? "payment-confirmed" : undefined
                        }
                      >
                        <td>{formatPaymentDate(payment.date)}</td>
                        <td className="payments-table-amount">
                          {formatMoney(payment.amount)}
                        </td>
                        <td>
                          {payment.type === "SALDO A FAVOR APLICADO" ? (
                            <span className="favor-balance-payment-type">
                              {payment.type}
                            </span>
                          ) : (
                            payment.type
                          )}
                        </td>
                        <td>
                          {paymentAccounts.find(
                            (account) => account.id === payment.account,
                          )?.name ?? payment.account ?? "—"}
                        </td>
                        <td>{payment.description}</td>
                        <td>
                          {payment.confirmed ? "Confirmado" : "Pendiente"}
                        </td>
                        <td>
                          {!payment.confirmed &&
                            !payment.centsAdjustment &&
                            payment.type.trim().toUpperCase() !== "SALDO A FAVOR APLICADO" && (
                              <button
                                type="button"
                                className="ghost payment-confirm-button"
                                onClick={() => openPaymentEdit(payment)}
                                disabled={paymentMutationInProgress}
                              >
                                Editar
                              </button>
                            )}
                          {!payment.confirmed && (
                            <button
                              type="button"
                              className="ghost payment-confirm-button"
                              onClick={() =>
                                void handleConfirmPayment(payment)
                              }
                              disabled={paymentMutationInProgress}
                            >
                              {confirmingPaymentId === payment.id
                                ? "Confirmando…"
                                : "Confirmar"}
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            <OrderFavorTrace
              orderId={selectedOrder.id}
              reloadKey={`${orderPayments.length}-${generatedFavorAmount}-${clientFavorBalance}`}
            />

            {loadingFavorBalance ? (
              <p className="table-message" role="status">
                Cargando saldo a favor del cliente…
              </p>
            ) :
            clientFavorBalance !== null &&
            clientFavorBalance > 0 &&
            amountLeft !== null &&
            amountLeft > 0 ? (
              <section className="apply-favor-balance" aria-labelledby="apply-favor-balance-title">
                <div>
                  <h3 id="apply-favor-balance-title">Aplicar saldo a favor del cliente</h3>
                  <p>
                    Saldo disponible: <strong>{formatMoney(clientFavorBalance)} MXN</strong>.
                  </p>
                  <p>
                    Monto del pago: <strong className="favor-balance-applied-amount">{formatMoney(favorBalanceToApply)} MXN</strong>
                  </p>
                  <p>
                    Saldo del cliente después de aplicar: <strong className="favor-balance-remaining-amount">{formatMoney(remainingFavorBalance)} MXN</strong>
                  </p>
                </div>
                <label>
                  Descripción (opcional)
                  <input
                    type="text"
                    value={favorBalanceDescription}
                    onChange={(event) => setFavorBalanceDescription(event.target.value)}
                    disabled={paymentMutationInProgress || applyingFavorBalance}
                    placeholder="Agrega un comentario"
                  />
                </label>
                <button
                  type="button"
                  onClick={() => void handleApplyFavorBalance()}
                  disabled={
                    paymentsError !== null ||
                    loadingPayments ||
                    favorBalanceToApply <= 0 ||
                    paymentMutationInProgress ||
                    applyingFavorBalance
                  }
                >
                  {applyingFavorBalance ? "Aplicando saldo…" : "Aplicar saldo"}
                </button>
              </section>
            ) : null}

            {pendingOverpayment !== null && (
              <section
                className="overpayment-favor-prompt"
                aria-labelledby="overpayment-favor-title"
                role="group"
              >
                <div>
                  <h3 id="overpayment-favor-title">Saldo a favor pendiente de guardar</h3>
                  <p>
                    El pedido tiene{" "}
                    <strong>{formatMoney(pendingOverpayment)} MXN</strong> en el saldo a favor del cliente.
                  </p>
                </div>
                <label>
                  Comentario
                  <input
                    type="text"
                    value={overpaymentDescription}
                    onChange={(event) => setOverpaymentDescription(event.target.value)}
                    disabled={savingOverpaymentToBalance}
                    placeholder="Ej. Pago de más"
                    required
                  />
                </label>
                <div className="overpayment-favor-actions">
                  <button
                    type="button"
                    onClick={() => void handleSaveOverpaymentToFavorBalance()}
                    disabled={savingOverpaymentToBalance}
                  >
                    {savingOverpaymentToBalance ? "Guardando…" : "Agregar saldo"}
                  </button>
                </div>
              </section>
            )}

            {overpaymentMessage && (
              <p className="overpayment-favor-success" role="status">
                {overpaymentMessage}
              </p>
            )}

            {paymentActionError && (
              <p className="table-message error" role="alert">
                {paymentActionError}
              </p>
            )}

            <form
              className="add-order-payment-form"
              onSubmit={(event) => void handleAddPayment(event)}
            >
              <h3>Registrar pago</h3>
              {bankAccountsError && (
                <p className="table-message error" role="alert">
                  {bankAccountsError}
                </p>
              )}
              <label>
                Monto (MXN)
                <input
                  type="number"
                  min="0.01"
                  step="0.01"
                  value={newPaymentAmount}
                  onChange={(event) => setNewPaymentAmount(event.target.value)}
                  disabled={
                    loadingPayments ||
                    paymentsError !== null ||
                    paymentMutationInProgress
                  }
                />
              </label>
              <label>
                Tipo
                <select
                  value={newPaymentType}
                  onChange={(event) => setNewPaymentType(event.target.value)}
                  required
                  disabled={
                    loadingPayments ||
                    paymentsError !== null ||
                    paymentMutationInProgress
                  }
                >
                  <option value="" disabled>Selecciona un tipo de pago</option>
                  <option value="TRANSFERENCIA">Transferencia</option>
                  <option value="DEPOSITO">Depósito</option>
                </select>
              </label>
              <label>
                Cuenta
                <select
                  value={newPaymentAccount}
                  onChange={(event) => setNewPaymentAccount(event.target.value)}
                  required
                  disabled={
                    loadingBankAccounts ||
                    bankAccountsError !== null ||
                    paymentAccounts.length === 0 ||
                    paymentMutationInProgress
                  }
                >
                  <option value="" disabled>
                    {loadingBankAccounts
                      ? "Cargando cuentas…"
                      : paymentAccounts.length === 0
                        ? "No hay cuentas bancarias disponibles"
                        : "Selecciona una cuenta"}
                  </option>
                  {paymentAccounts.map((account) => (
                    <option key={account.id} value={account.id}>
                      {account.name}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Descripción (opcional)
                <input
                  type="text"
                  value={newPaymentDescription}
                  onChange={(event) =>
                    setNewPaymentDescription(event.target.value)
                  }
                  disabled={
                    loadingPayments ||
                    paymentsError !== null ||
                    paymentMutationInProgress
                  }
                />
              </label>
              <label>
                Fecha
                <input
                  type="datetime-local"
                  value={newPaymentDate}
                  onChange={(event) => setNewPaymentDate(event.target.value)}
                  required
                  disabled={
                    loadingPayments ||
                    paymentsError !== null ||
                    paymentMutationInProgress
                  }
                />
              </label>
              <button
                type="submit"
                disabled={
                  loadingPayments ||
                  paymentsError !== null ||
                  loadingBankAccounts ||
                  bankAccountsError !== null ||
                  paymentAccounts.length === 0 ||
                  !newPaymentAccount ||
                  loadingOrderProducts ||
                  orderProductsError !== null ||
                  orderProducts.length === 0 ||
                  selectedOrder.total === null ||
                  selectedOrder.total <= 0 ||
                  paymentMutationInProgress
                }
              >
                {creatingPayment ? "Guardando pago…" : "Agregar pago"}
              </button>
            </form>
          </section>
          <section
            id="order-products-panel"
            className="order-tab-panel"
            role="tabpanel"
            aria-labelledby="order-products-tab"
            hidden={activeOrderTab !== "products"}
          >
            <section aria-labelledby="sales-order-products-title">
              <h3 id="sales-order-products-title">Productos</h3>
              {loadingOrderProducts ? (
                <p className="table-message" role="status">
                  Cargando productos…
                </p>
              ) : orderProductsError ? (
                <p className="table-message error" role="alert">
                  {orderProductsError}
                </p>
              ) : orderProducts.length === 0 ? (
                <p className="table-message">No hay productos registrados para este pedido.</p>
              ) : (
                <div className="spreadsheet-wrap">
                  <table className="spreadsheet-table order-products-table">
                    <thead>
                      <tr>
                        <th scope="col">Nombre del producto</th>
                        <th scope="col">Cantidad</th>
                        <th scope="col">Precio unitario (USD)</th>
                        <th scope="col">Total dólares (USD)</th>
                        <th scope="col">Total (MXN)</th>
                        <th scope="col">Acciones</th>
                        <th scope="col">Estado</th>
                      </tr>
                    </thead>
                    <tbody>
                      {orderProducts.map((product) => (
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
                          <td>
                            <input
                              type="number"
                              min="0"
                              step="1"
                              aria-label={`Cantidad de ${product.productName ?? "producto"}`}
                              value={
                                quantityInputs[product.id] ??
                                (product.quantity === null
                                  ? ""
                                  : String(product.quantity))
                              }
                              onChange={(event) => {
                                setQuantityInputs((current) => ({
                                  ...current,
                                  [product.id]: event.target.value,
                                }));
                                setQuantityUpdateError(null);
                              }}
                              disabled={
                                productMutationInProgress
                              }
                            />
                          </td>
                          <td>
                            {product.unitPrice === null
                              ? "—"
                              : formatMoney(product.unitPrice)}
                          </td>
                          <td>{formatMoney(getProductTotalDollars(product))}</td>
                          <td>
                            {formatMoney(
                              getProductTotalMxn(product, selectedChangeValue),
                            )}
                          </td>
                          <td>
                            <button
                              type="button"
                              className="ghost"
                              onClick={() =>
                                void handleUpdateProductQuantity(product)
                              }
                              disabled={
                                productMutationInProgress ||
                                Number(quantityInputs[product.id]) ===
                                  product.quantity
                              }
                            >
                              {updatingProductId === product.id
                                ? "Guardando…"
                                : "Guardar"}
                            </button>
                            <button
                              type="button"
                              className="ghost"
                              onClick={() => void handleDeleteProduct(product)}
                              disabled={
                                productMutationInProgress
                              }
                            >
                              {deletingProductId === product.id
                                ? "Eliminando…"
                                : "Eliminar"}
                            </button>
                          </td>
                          <td>
                            <select
                              className="order-product-status"
                              aria-label={`Cambiar estado de ${product.productName ?? "producto"}`}
                              value=""
                              disabled={productMutationInProgress}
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
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
              {deleteProductError && (
                <p className="table-message error" role="alert">
                  {deleteProductError}
                </p>
              )}
              {quantityUpdateError && (
                <p className="table-message error" role="alert">
                  {quantityUpdateError}
                </p>
              )}
              {statusUpdateError && (
                <p className="table-message error" role="alert">
                  {statusUpdateError}
                </p>
              )}
              <form className="add-order-product-form inventory-order-product-form" onSubmit={(event) => void handleInventorySearch(event)}>
                <h4>Agregar producto al pedido</h4>
                <label>
                  Buscar producto en inventario
                  <input
                    type="search"
                    value={inventorySearch}
                    onChange={(event) => {
                      setInventorySearch(event.target.value);
                      setInventorySearchSubmitted(false);
                      setInventoryResults([]);
                      setSelectedInventoryProduct(null);
                      setAddProductError(null);
                    }}
                    placeholder="Escribe un nombre y presiona Enter"
                    disabled={productMutationInProgress || searchingInventory}
                  />
                </label>
                <button type="submit" disabled={productMutationInProgress || searchingInventory || !inventorySearch.trim()}>
                  {searchingInventory ? "Buscando…" : "Buscar"}
                </button>
                {inventorySearchSubmitted && !searchingInventory && inventoryResults.length === 0 && !addProductError && (
                  <p className="table-message">No se encontraron productos. Revisa el nombre e intenta de nuevo.</p>
                )}
                {inventoryResults.length > 0 && (
                  <div className="inventory-order-product-results" role="listbox" aria-label="Productos del inventario">
                    {inventoryResults.map((product) => (
                      <button
                        type="button"
                        role="option"
                        aria-selected={selectedInventoryProduct?.id === product.id}
                        className={`inventory-order-product-option ${selectedInventoryProduct?.id === product.id ? "selected" : ""}`}
                        key={product.id}
                        onClick={() => {
                          setSelectedInventoryProduct(product);
                          setAddProductError(null);
                        }}
                        disabled={productMutationInProgress}
                      >
                        <span>{product.name}</span><strong>{formatMoney(product.unit_price)} USD</strong>
                      </button>
                    ))}
                  </div>
                )}
              </form>
              <form className="add-order-product-form inventory-order-product-form" onSubmit={(event) => { event.preventDefault(); void handleAddProduct(); }}>
                {selectedInventoryProduct && (
                  <div className="selected-inventory-order-product">
                    <span>Producto seleccionado</span>
                    <strong>{selectedInventoryProduct.name}</strong>
                    <span>Precio unitario: {formatMoney(selectedInventoryProduct.unit_price)} USD</span>
                  </div>
                )}
                <label>
                  Cantidad
                  <input
                    type="number"
                    min="0"
                    step="1"
                    value={newProductQuantity}
                    onChange={(event) => {
                      setNewProductQuantity(event.target.value);
                      setAddProductError(null);
                    }}
                    required
                    disabled={!selectedInventoryProduct || productMutationInProgress}
                  />
                </label>
                <button type="submit" disabled={!selectedInventoryProduct || productMutationInProgress || loadingOrderProducts}>
                  {addingProduct ? "Agregando…" : "Agregar producto"}
                </button>
                {addProductError && <p className="table-message error" role="alert">{addProductError}</p>}
              </form>
            </section>
          </section>
          <section
            id="order-comments-panel"
            className="order-tab-panel"
            role="tabpanel"
            aria-labelledby="order-comments-tab"
            hidden={activeOrderTab !== "comments"}
          >
            <section
              className="order-comments-editor"
              aria-labelledby="order-comments-heading"
            >
              <div>
                <h3 id="order-comments-heading">Comentarios del pedido</h3>
                <p>Agrega o actualiza notas para este pedido.</p>
              </div>
              <label htmlFor="order-comments-input">Comentarios</label>
              <textarea
                id="order-comments-input"
                value={orderCommentsDraft}
                onChange={(event) => {
                  setOrderCommentsDraft(event.target.value);
                  setOrderCommentsSaved(false);
                  setOrderCommentsError(null);
                }}
                rows={5}
                disabled={savingOrderComments}
              />
              <div className="order-comments-actions">
                {orderCommentsError && (
                  <p className="table-message error" role="alert">
                    {orderCommentsError}
                  </p>
                )}
                {orderCommentsSaved && (
                  <p className="table-message" role="status">
                    Comentarios guardados.
                  </p>
                )}
                <button
                  type="button"
                  onClick={() => void handleSaveOrderComments()}
                  disabled={
                    savingOrderComments ||
                    orderCommentsDraft === (selectedOrder.comments ?? "")
                  }
                >
                  {savingOrderComments ? "Guardando…" : "Guardar comentarios"}
                </button>
              </div>
            </section>
          </section>
          {editingPayment && (
            <div className="dialog-backdrop">
              <section
                className="dialog"
                role="alertdialog"
                aria-modal="true"
                aria-labelledby="edit-payment-title"
              >
                <div className="dialog-header">
                  <div>
                    <p className="eyebrow">Actualizar pago</p>
                    <h2 id="edit-payment-title">Confirmar nuevo monto</h2>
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
                <form className="dialog-form" onSubmit={(event) => void handleUpdatePayment(event)}>
                  <p>
                    Monto actual: <strong>{formatMoney(editingPayment.amount)} MXN</strong>
                  </p>
                  <label>
                    Nuevo monto (MXN)
                    <input
                      type="number"
                      min="0.01"
                      step="0.01"
                      value={editingPaymentAmount}
                      onChange={(event) => setEditingPaymentAmount(event.target.value)}
                      disabled={updatingPayment}
                      required
                    />
                  </label>
                  {paymentActionError && (
                    <p className="table-message error" role="alert">{paymentActionError}</p>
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
                    <button type="submit" disabled={updatingPayment}>
                      {updatingPayment ? "Actualizando…" : "Confirmar actualización"}
                    </button>
                  </div>
                </form>
              </section>
            </div>
          )}
          {orderScreenshot && (
            <div className="dialog-backdrop">
              <section
                className="dialog order-screenshot-dialog"
                role="dialog"
                aria-modal="true"
                aria-labelledby="order-screenshot-title"
              >
                <div className="dialog-header">
                  <div>
                    <p className="eyebrow">Imagen para el cliente</p>
                    <h2 id="order-screenshot-title">Imagen del pedido</h2>
                  </div>
                  <button
                    type="button"
                    className="dialog-close"
                    aria-label="Cerrar vista previa de la imagen del pedido"
                    onClick={() => {
                      setOrderScreenshot(null);
                      setOrderScreenshotCopyMessage(null);
                    }}
                  >
                    ×
                  </button>
                </div>
                <div className="order-screenshot-options">
                  <label>
                    <input
                      type="checkbox"
                      checked={showScreenshotPendingBalance}
                      onChange={(event) =>
                        void handleCreateOrderScreenshot({
                          showPendingBalance: event.target.checked,
                          showLatestFavorApplied: showScreenshotLatestFavorApplied,
                          showGeneratedFavor: showScreenshotGeneratedFavor,
                        })
                      }
                    />
                    <span>Mostrar saldo pendiente</span>
                  </label>
                  <label>
                    <input
                      type="checkbox"
                      checked={showScreenshotLatestFavorApplied}
                      onChange={(event) =>
                        void handleCreateOrderScreenshot({
                          showPendingBalance: showScreenshotPendingBalance,
                          showLatestFavorApplied: event.target.checked,
                          showGeneratedFavor: showScreenshotGeneratedFavor,
                        })
                      }
                    />
                    <span>Mostrar último S/A aplicado</span>
                  </label>
                  <label>
                    <input
                      type="checkbox"
                      checked={showScreenshotGeneratedFavor}
                      onChange={(event) =>
                        void handleCreateOrderScreenshot({
                          showPendingBalance: showScreenshotPendingBalance,
                          showLatestFavorApplied: showScreenshotLatestFavorApplied,
                          showGeneratedFavor: event.target.checked,
                        })
                      }
                    />
                    <span>Mostrar s/a generado</span>
                  </label>
                </div>
                <div className="order-screenshot-preview">
                  <img
                    src={orderScreenshot.url}
                    alt={`Pedido de ${selectedOrder.clientName ?? "cliente"}`}
                  />
                </div>
                <div className="order-screenshot-actions">
                  {orderScreenshotCopyMessage && (
                    <p
                      className={
                        orderScreenshotCopyMessage.kind === "success"
                          ? "banner"
                          : "error"
                      }
                      role={
                        orderScreenshotCopyMessage.kind === "success"
                          ? "status"
                          : "alert"
                      }
                    >
                      {orderScreenshotCopyMessage.text}
                    </p>
                  )}
                  <button
                    type="button"
                    onClick={() => void handleCopyOrderScreenshot()}
                  >
                    Copiar imagen
                  </button>
                </div>
              </section>
            </div>
          )}
        </section>
      ) : loading ? (
        <p className="table-message" role="status">Cargando…</p>
      ) : error ? (
        <p className="table-message error" role="alert">{error}</p>
      ) : sellDates.length === 0 ? (
        <div className="empty-table">
          <p>No se encontraron fechas de venta disponibles.</p>
          <span>Registrar fecha de venta</span>
        </div>
      ) : (
        <>
          <section className="sales-date-order-actions" aria-label="Acciones para la fecha seleccionada">
            <div className="sales-date-summary">
              <span className="sales-date-icon" aria-hidden="true">
                <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                  <rect x="3" y="5" width="18" height="16" rx="3" />
                  <path d="M3 10h18M8 3v4M16 3v4" />
                </svg>
              </span>
              <div>
                <p className="eyebrow">Fecha de venta seleccionada</p>
                <div className="sales-date-details">
                  <strong className="sales-date-value">{formatDate(sellDates.find((date) => String(date.id) === selectedSellDateId)?.date ?? "")}</strong>
                  <span className="sales-date-change-value">Tipo de cambio: <strong>{formatExchangeRate(selectedChangeValue)}</strong></span>
                </div>
              </div>
            </div>
            <div className="sales-date-order-buttons">
              <button type="button" onClick={() => { setEmptyOrderError(null); setEmptyOrderOpen(true); }}>Agregar nuevo pedido</button>
              <button type="button" className="ghost" onClick={() => { window.location.hash = `#/sales/bulk?sellDateId=${selectedSellDateId}`; }}>Crear pedidos por producto</button>
            </div>
          </section>
          <section className="sales-order-count" aria-live="polite">
            <span>Pedidos de la fecha seleccionada</span>
            {loadingOrderCount ? (
              <p className="table-message" role="status">Cargando contador de pedidos…</p>
            ) : orderCountError ? (
              <p className="table-message error" role="alert">{orderCountError}</p>
            ) : (
              <strong>
                {orderCount === null
                  ? "— pedidos"
                  : `${orderCount} ${orderCount === 1 ? "pedido" : "pedidos"}`}
              </strong>
            )}
          </section>
          <section
            className="content-card sales-order-search"
            aria-labelledby="sales-order-search-title"
          >
            <div className="content-card-header">
              <div>
                <h2 id="sales-order-search-title">Pedidos de la fecha seleccionada</h2>
              </div>
              <label className="search-field">
                <span>Nombre del cliente</span>
                <input
                  type="search"
                  value={clientSearchTerm}
                  onChange={(event) => setClientSearchTerm(event.target.value)}
                  placeholder="Buscar por nombre del cliente"
                />
              </label>
            </div>
            <div className="sales-order-filter-bar">
              <div
                className="sales-order-filter-chips"
                role="group"
                aria-label="Filtrar pedidos por estado de pago"
              >
                {ORDER_PAYMENT_FILTERS.map((filter) => {
                  const count =
                    clientFilteredOrders.filter((order) =>
                      matchesOrderPaymentFilter(order, filter.id),
                    ).length;
                  return (
                    <button
                      key={filter.id}
                      type="button"
                      className={`sales-order-filter-chip${
                        orderPaymentFilter === filter.id ? " active" : ""
                      }`}
                      aria-pressed={orderPaymentFilter === filter.id}
                      onClick={() => setOrderPaymentFilter(filter.id)}
                    >
                      {filter.label} <span>{count}</span>
                    </button>
                  );
                })}
              </div>
              <div className="sales-order-filter-actions">
              <button
                type="button"
                className="impayments-report-button"
                onClick={() => void handleCreateImpaymentsReport()}
                disabled={loadingMatchingOrders || Boolean(matchingOrdersError) || generatingImpaymentsReport}
              >
                {generatingImpaymentsReport ? "Preparando…" : "Impagos"}
              </button>
              </div>
            </div>
            {copyOrdersMessage && (
              <div className="copy-orders-notice banner" role="status">
                <span>{copyOrdersMessage}</span>
                <button
                  type="button"
                  className="ghost"
                  aria-label="Cerrar aviso de Excel copiado"
                  onClick={() => setCopyOrdersMessage(null)}
                >
                  ×
                </button>
              </div>
            )}
            {impaymentsReportError && !impaymentsReport && (
              <p className="table-message error" role="alert">{impaymentsReportError}</p>
            )}
            {loadingMatchingOrders ? (
              <p className="table-message" role="status">Cargando pedidos…</p>
            ) : matchingOrdersError ? (
              <p className="table-message error" role="alert">
                {matchingOrdersError}
              </p>
            ) : filteredMatchingOrders.length === 0 ? (
              <div className="empty-table">
                <p>
                  {matchingOrders.length === 0
                    ? "No hay pedidos para esta fecha de venta"
                    : clientFilteredOrders.length === 0
                      ? "No hay pedidos que coincidan con esta búsqueda de cliente"
                      : "No hay pedidos con este estado de pago"}
                </p>
              </div>
            ) : (
              <div className="sales-order-results" aria-label="Pedidos coincidentes">
                {filteredMatchingOrders.map((order) => (
                  <button
                    type="button"
                    className="sales-order-result"
                    key={order.id}
                    onClick={() => {
                      setActiveOrderTab("payments");
                      setSelectedOrder(order);
                      setOrderCommentsDraft(order.comments ?? "");
                      setOrderCommentsError(null);
                      setOrderCommentsSaved(false);
                    }}
                    aria-label={`Abrir pedido ${order.internalNumber ?? "desconocido"} para ${order.clientName ?? "cliente desconocido"}`}
                  >
                    <span>
                      <span className="sales-order-result-label">
                        Número interno
                      </span>
                      <strong>{order.internalNumber ?? "—"}</strong>
                    </span>
                    <span>
                      <span className="sales-order-result-label">
                        Cliente
                      </span>
                      <strong>{order.clientName ?? "Cliente desconocido"}</strong>
                    </span>
                    <span className="sales-order-result-total">
                      <span className="sales-order-result-label">
                        Pagado (MXN)
                      </span>
                      <strong>{formatMoney(order.payed)}</strong>
                    </span>
                    <span className="sales-order-result-total">
                      <span className="sales-order-result-label">
                        Total (MXN)
                      </span>
                      <strong>{formatMoney(order.total)}</strong>
                    </span>
                    <span className="sales-order-result-comments">
                      <span className="sales-order-result-label">
                        Comentarios
                      </span>
                      <strong>{order.comments?.trim() || "—"}</strong>
                    </span>
                  </button>
                ))}
              </div>
            )}
          </section>
        </>
      )}
      {impaymentsReport && (
        <div className="dialog-backdrop">
          <section
            className="dialog order-screenshot-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="impayments-report-title"
          >
            <div className="dialog-header">
              <div>
                <p className="eyebrow">Reporte para compartir</p>
                <h2 id="impayments-report-title">Impagos</h2>
              </div>
              <button
                type="button"
                className="dialog-close"
                aria-label="Cerrar reporte de impagos"
                onClick={() => {
                  setImpaymentsReport(null);
                  setImpaymentsReportMessage(null);
                  setImpaymentsReportError(null);
                  setImpaymentsPdfPath(null);
                }}
              >
                ×
              </button>
            </div>
            <div className="order-screenshot-preview">
              <img src={impaymentsReport.url} alt="Reporte de saldos pendientes por pedido" />
            </div>
            <div className="order-screenshot-actions impayments-report-actions">
              {impaymentsReportError && <p className="error" role="alert">{impaymentsReportError}</p>}
              {impaymentsReportMessage && <p className="banner" role="status">{impaymentsReportMessage}</p>}
              {impaymentsPdfPath && (
                <button type="button" className="ghost" onClick={() => void handleRevealImpaymentsPdf()}>
                  Mostrar PDF en carpeta
                </button>
              )}
              <button type="button" onClick={() => void handleCopyImpaymentsReport()}>
                Copiar imagen
              </button>
              <button type="button" onClick={() => void handleSaveImpaymentsPdf()} disabled={savingImpaymentsPdf}>
                {savingImpaymentsPdf ? "Guardando PDF…" : "Generar PDF"}
              </button>
            </div>
          </section>
        </div>
      )}
      <AddSellDateDialog
        open={sellDateDialogOpen}
        submitting={sellDateSubmitting}
        error={sellDateSubmitError}
        onClose={() => { if (!sellDateSubmitting) { setSellDateDialogOpen(false); setSellDateSubmitError(null); } }}
        onSubmit={handleCreateSellDate}
      />
      <CreateEmptyOrderDialog open={emptyOrderOpen} submitting={emptyOrderSubmitting} error={emptyOrderError} onClose={() => { if (!emptyOrderSubmitting) { setEmptyOrderOpen(false); setEmptyOrderError(null); } }} onSubmit={handleCreateEmptyOrder} />
    </AppShell>
  );
}
