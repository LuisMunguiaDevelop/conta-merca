import { useState, type ReactNode } from "react";
import { useAuth } from "../../features/auth/AuthContext";
import { getCurrentRoute } from "../../app/currentRoute";

type AppShellProps = {
  title: string;
  children?: ReactNode;
  headerContent?: ReactNode;
  hideHeader?: boolean;
  contentClassName?: string;
};

export function AppShell({ title, children, headerContent, hideHeader = false, contentClassName = "" }: AppShellProps) {
  const { session, signOut, authRequired } = useAuth();
  const [signingOut, setSigningOut] = useState(false);
  const path = getCurrentRoute();

  async function handleSignOut() {
    setSigningOut(true);
    await signOut();
    setSigningOut(false);
  }

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <a className="brand" href="#/">
          <span className="brand-mark" aria-hidden="true">CM</span>
          <span>Conta Merca</span>
        </a>

        <nav className="sidebar-nav" aria-label="Main navigation">
          <a
            className={path === "/clients" ? "nav-item active" : "nav-item"}
            href="#/clients"
          >
            <span className="nav-icon" aria-hidden="true">
              <svg viewBox="0 0 24 24">
                <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75" />
              </svg>
            </span>
            <span>Clientes</span>
          </a>
          <a
            className={path === "/sales" || path === "/sales/bulk" ? "nav-item active" : "nav-item"}
            href="#/sales"
          >
            <span className="nav-icon" aria-hidden="true">
              <svg viewBox="0 0 24 24">
                <path d="M12 2v20m5-16H9a3 3 0 0 0 0 6h6a3 3 0 0 1 0 6H6" />
              </svg>
            </span>
            <span>Ventas</span>
          </a>
          <a
            className={path === "/inventory" ? "nav-item active" : "nav-item"}
            href="#/inventory"
          >
            <span className="nav-icon" aria-hidden="true">
              <svg viewBox="0 0 24 24">
                <path d="M3 7.5 12 3l9 4.5v9L12 21l-9-4.5v-9ZM3.5 7.8 12 12l8.5-4.2M12 12v9" />
              </svg>
            </span>
            <span>Inventario</span>
          </a>
          <a
            className={path === "/configuration" ? "nav-item active" : "nav-item"}
            href="#/configuration"
          >
            <span className="nav-icon" aria-hidden="true">
              <svg viewBox="0 0 24 24">
                <path d="M12 8.5a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7ZM19.4 15a1.7 1.7 0 0 0 .34 1.88l.06.06-1.7 2.94-.09-.03a1.7 1.7 0 0 0-1.8.35l-.07.06h-3.4l-.02-.09a1.7 1.7 0 0 0-1.2-1.33l-.09-.03-1.7-2.94.06-.07a1.7 1.7 0 0 0 .35-1.8l-.03-.09v-3.4l.09-.02a1.7 1.7 0 0 0 1.33-1.2l.03-.09 2.94-1.7.07.06a1.7 1.7 0 0 0 1.8.35l.09-.03h3.4l.02.09a1.7 1.7 0 0 0 1.2 1.33l.09.03 1.7 2.94-.06.07A1.7 1.7 0 0 0 19.4 15Z" transform="translate(-2 -2) scale(.95)" />
              </svg>
            </span>
            <span>Configuracion</span>
          </a>
          <a
            className={path === "/transfers" ? "nav-item active" : "nav-item"}
            href="#/transfers"
          >
            <span className="nav-icon" aria-hidden="true">
              <svg viewBox="0 0 24 24">
                <path d="M4 7h15m0 0-4-4m4 4-4 4M20 17H5m0 0 4-4m-4 4 4 4" />
              </svg>
            </span>
            <span>Confirmar pagos</span>
          </a>
        </nav>

        {authRequired && <div className="sidebar-account">
          {session?.user.email && (
            <span className="account-email" title={session.user.email}>
              {session.user.email}
            </span>
          )}
          <button
            type="button"
            className="ghost sign-out"
            onClick={() => void handleSignOut()}
            disabled={signingOut}
          >
            {signingOut ? "Cerrando sesión…" : "Cerrar sesión"}
          </button>
        </div>}
      </aside>

      <main className={`main-area${hideHeader ? " main-area-fill" : ""}`}>
        {!hideHeader && (
          <header className="page-header">
            {headerContent ?? <h1>{title}</h1>}
          </header>
        )}
        {children != null && (
          <section className={`page-content${contentClassName ? ` ${contentClassName}` : ""}`}>
            {children}
          </section>
        )}
      </main>
    </div>
  );
}
