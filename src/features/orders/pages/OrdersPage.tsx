import { useEffect, useState } from "react";
import { AppShell } from "../../../shared/layout/AppShell";
import { formatDate } from "../../../shared/utils/formatDate";
import { getSellDates } from "../../sell-dates/api/sellDatesApi";
import type { SellDate } from "../../sell-dates/types";
import { getOrdersForSellDate } from "../api/ordersApi";
import type { OrderClient } from "../types";

function getErrorMessage(error: unknown, fallback: string) {
  if (error instanceof Error) return error.message;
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

export function OrdersPage() {
  const [sellDates, setSellDates] = useState<SellDate[]>([]);
  const [selectedSellDateId, setSelectedSellDateId] = useState("");
  const [orders, setOrders] = useState<OrderClient[]>([]);
  const [loadingSellDates, setLoadingSellDates] = useState(true);
  const [loadingOrders, setLoadingOrders] = useState(false);
  const [sellDatesError, setSellDatesError] = useState<string | null>(null);
  const [ordersError, setOrdersError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;

    async function loadSellDates() {
      try {
        const data = await getSellDates();
        if (!active) return;
        setSellDates(data);
        setSelectedSellDateId(data[0]?.id ?? "");
      } catch (error) {
        if (active) {
          setSellDatesError(getErrorMessage(error, "Couldn't load sell dates."));
        }
      } finally {
        if (active) setLoadingSellDates(false);
      }
    }

    void loadSellDates();
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!selectedSellDateId) {
      setOrders([]);
      setOrdersError(null);
      return;
    }

    let active = true;
    setLoadingOrders(true);
    setOrdersError(null);

    async function loadOrders() {
      try {
        const data = await getOrdersForSellDate(selectedSellDateId);
        if (active) setOrders(data);
      } catch (error) {
        if (active) {
          setOrdersError(getErrorMessage(error, "Couldn't load orders."));
        }
      } finally {
        if (active) setLoadingOrders(false);
      }
    }

    void loadOrders();
    return () => {
      active = false;
    };
  }, [selectedSellDateId]);

  const selectedSellDate = sellDates.find(
    (sellDate) => sellDate.id === selectedSellDateId,
  );

  return (
    <AppShell title="Orders">
      <div className="content-card">
        <div className="content-card-header orders-header">
          <div>
            <p className="eyebrow">Sales management</p>
            <h2>Orders</h2>
          </div>
          <label className="sell-date-select">
            Sell date
            <select
              value={selectedSellDateId}
              onChange={(event) => setSelectedSellDateId(event.target.value)}
              disabled={loadingSellDates || sellDates.length === 0}
            >
              {sellDates.length === 0 && <option value="">No sell dates</option>}
              {sellDates.map((sellDate) => (
                <option key={sellDate.id} value={sellDate.id}>
                  {formatDate(sellDate.date)}
                </option>
              ))}
            </select>
          </label>
        </div>

        {loadingSellDates ? (
          <p className="table-message" role="status">Loading sell dates…</p>
        ) : sellDatesError ? (
          <p className="table-message error" role="alert">{sellDatesError}</p>
        ) : sellDates.length === 0 ? (
          <div className="empty-table">
            <p>No sell dates available</p>
            <span>Register a sell date before viewing orders.</span>
          </div>
        ) : loadingOrders ? (
          <p className="table-message" role="status">Loading orders…</p>
        ) : ordersError ? (
          <p className="table-message error" role="alert">{ordersError}</p>
        ) : orders.length === 0 ? (
          <div className="empty-table">
            <p>No orders for this sell date</p>
            <span>
              {selectedSellDate
                ? `There are no orders for ${formatDate(selectedSellDate.date)}.`
                : "Select a sell date to view its orders."}
            </span>
          </div>
        ) : (
          <div className="orders-table" role="table" aria-label="Orders">
            <div className="order-row table-head" role="row">
              <span role="columnheader">Client</span>
              <span role="columnheader" className="order-amount">Amount</span>
            </div>
            {orders.map((order) => (
              <div className="order-row" role="row" key={order.id}>
                <span role="cell" className="client-name">{order.clientName}</span>
                <span role="cell" className="order-amount">
                  {order.amount.toLocaleString("en-US", {
                    minimumFractionDigits: 2,
                    maximumFractionDigits: 2,
                  })}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </AppShell>
  );
}
