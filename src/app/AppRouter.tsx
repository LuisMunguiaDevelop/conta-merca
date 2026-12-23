import { useSyncExternalStore } from "react";
import { ClientsPage } from "../features/clients/pages/ClientsPage";
import { DashboardPage } from "../features/dashboard/pages/DashboardPage";
import { SellDatesPage } from "../features/sell-dates/pages/SellDatesPage";
import { OrdersPage } from "../features/orders/pages/OrdersPage";
import { OrderResumePage } from "../features/orders/pages/OrderResumePage";
import { TestPage } from "../features/test/pages/TestPage";
import { SalesPage } from "../features/sales/pages/SalesPage";
import { ConfigurationPage } from "../features/configuration/pages/ConfigurationPage";
import { TransfersPage } from "../features/transfers/pages/TransfersPage";
import { InventoryPage } from "../features/inventory/pages/InventoryPage";
import { BulkOrdersPage } from "../features/sales/pages/BulkOrdersPage";
import { getCurrentRoute } from "./currentRoute";

function subscribeToRouteChanges(onChange: () => void) {
  window.addEventListener("hashchange", onChange);
  return () => window.removeEventListener("hashchange", onChange);
}

export function AppRouter() {
  const path = useSyncExternalStore(subscribeToRouteChanges, getCurrentRoute);

  if (path === "/clients") {
    return <ClientsPage />;
  }
  if (path === "/sell-dates") {
    return <SellDatesPage />;
  }
  if (path === "/orders") {
    return <OrdersPage />;
  }
  if (path === "/order-resume") {
    return <OrderResumePage />;
  }
  if (path === "/test") {
    return <TestPage />;
  }
  if (path === "/sales") {
    return <SalesPage />;
  }
  if (path === "/sales/bulk") {
    return <BulkOrdersPage />;
  }
  if (path === "/configuration") {
    return <ConfigurationPage />;
  }
  if (path === "/transfers") {
    return <TransfersPage />;
  }
  if (path === "/inventory") {
    return <InventoryPage />;
  }

  return <DashboardPage />;
}
