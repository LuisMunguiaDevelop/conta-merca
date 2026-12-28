import { AppShell } from "../../../shared/layout/AppShell";

export function DashboardPage() {
  return (
    <AppShell title="Overview">
      <div className="empty-state">
        <h2>Bienvenido a Conta merca</h2>
        <p>Select a section from the navigation to get started.</p>
      </div>
    </AppShell>
  );
}
