import { AppShell } from "../../../shared/layout/AppShell";
import { BulkOrderWizard } from "../components/BulkOrderWizard";

export function BulkOrdersPage() {
  return (
    <AppShell title="Agregar pedidos">
      <BulkOrderWizard />
    </AppShell>
  );
}
