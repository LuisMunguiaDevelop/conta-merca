import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { backendRequest } from "../../lib/backend";

type User = { id: string; name: string; email: string; role: "admin" | "cashier"; createdAt: string };
type Session = { access_token: string; user: User; expires_at: string };
type AuthContextValue = { configured: boolean; authRequired: boolean; loading: boolean; session: Session | null; signIn: (email: string, password: string) => Promise<string | null>; signOut: () => Promise<void> };
const STORAGE_KEY = "conta-merca-auth";
const AuthContext = createContext<AuthContextValue | null>(null);
const configured = Boolean(import.meta.env.VITE_BACKEND_URL || window.location.hostname === "localhost" || window.location.hostname === "127.0.0.1");
const authRequired = import.meta.env.VITE_AUTH_REQUIRED?.trim().toLowerCase() !== "false";

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(authRequired);
  useEffect(() => {
    if (!authRequired) { setLoading(false); return; }
    const stored = localStorage.getItem(STORAGE_KEY);
    if (!stored) { setLoading(false); return; }
    try {
      const candidate = JSON.parse(stored) as Session;
      if (new Date(candidate.expires_at).getTime() <= Date.now()) throw new Error("Expired session");
      backendRequest<User>("/api/auth/session", { headers: { authorization: `Bearer ${candidate.access_token}` } })
        .then((user) => setSession({ ...candidate, user }))
        .catch(() => localStorage.removeItem(STORAGE_KEY))
        .finally(() => setLoading(false));
    } catch { localStorage.removeItem(STORAGE_KEY); setLoading(false); }
  }, []);
  const value = useMemo<AuthContextValue>(() => ({
    configured, authRequired, loading, session,
    async signIn(email, password) {
      try {
        const result = await backendRequest<{ token: string; user: User; expiresAt: string }>("/api/auth/login", { method: "POST", body: JSON.stringify({ email: email.trim(), password }) });
        const next: Session = { access_token: result.token, user: result.user, expires_at: result.expiresAt };
        localStorage.setItem(STORAGE_KEY, JSON.stringify(next)); setSession(next); return null;
      } catch (error) { return friendlyAuthError(error instanceof Error ? error.message : ""); }
    },
    async signOut() {
      if (session) await backendRequest<void>("/api/auth/logout", { method: "POST", headers: { authorization: `Bearer ${session.access_token}` } }).catch(() => undefined);
      localStorage.removeItem(STORAGE_KEY); setSession(null);
    },
  }), [loading, session]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error("useAuth must be used within AuthProvider");
  return context;
}

function friendlyAuthError(message: string) {
  if (/invalid email or password/i.test(message)) return "El correo o la contraseña no son correctos.";
  if (/fetch|network|failed to/i.test(message)) return "No se pudo conectar con el servidor. Revisa tu conexión.";
  return "No se pudo iniciar sesión. Revisa tu correo y contraseña.";
}
