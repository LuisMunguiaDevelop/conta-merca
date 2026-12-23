import { AppRouter } from "./app/AppRouter";
import { AuthProvider, useAuth } from "./features/auth/AuthContext";
import { LoginPage } from "./features/auth/pages/LoginPage";
import "./App.css";

function Gate() {
  const { loading, session, authRequired } = useAuth();

  if (!authRequired) return <AppRouter />;

  if (loading) {
    return (
      <main className="screen">
        <p className="status" role="status">
          <span className="spinner" aria-hidden="true" />
          Opening your session…
        </p>
      </main>
    );
  }

  return session ? <AppRouter /> : <LoginPage />;
}

export default function App() {
  return (
    <AuthProvider>
      <Gate />
    </AuthProvider>
  );
}
