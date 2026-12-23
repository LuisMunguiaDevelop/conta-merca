import { FormEvent, useState } from "react";
import { useAuth } from "../AuthContext";

const EMAIL_KEY = "conta-merca-email";

export function LoginPage() {
  const { configured, signIn } = useAuth();
  const [email, setEmail] = useState(
    () => localStorage.getItem(EMAIL_KEY) ?? "",
  );
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    setSubmitting(true);

    const trimmedEmail = email.trim();
    const message = await signIn(trimmedEmail, password);
    if (message) {
      setError(message);
      setSubmitting(false);
      return;
    }

    localStorage.setItem(EMAIL_KEY, trimmedEmail);
  }

  return (
    <main className="screen">
      <form className="card" onSubmit={handleSubmit}>
        <p className="eyebrow">Conta Merca</p>
        <h1>Bienvenido</h1>
        <p className="lede">Inicia sesión con tu correo y contraseña.</p>

        {!configured && (
          <p className="banner" role="status">
            La aplicación no tiene configurada la conexión con el servidor.
            Revisa la configuración y reinicia.
          </p>
        )}

        <label>
          Correo electrónico
          <input
            type="email"
            name="email"
            autoComplete="username"
            autoFocus={!email}
            placeholder="correo@ejemplo.com"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            required
            disabled={!configured || submitting}
          />
        </label>

        <label>
          Contraseña
          <span className="field-control">
            <input
              type={showPassword ? "text" : "password"}
              name="password"
              autoComplete="current-password"
              autoFocus={Boolean(email)}
              placeholder="Your password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              required
              disabled={!configured || submitting}
            />
            <button
              type="button"
              className="text-button"
              onClick={() => setShowPassword((visible) => !visible)}
              disabled={!configured || submitting}
            >
              {showPassword ? "Ocultar" : "Mostrar"}
            </button>
          </span>
        </label>

        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}

        <button type="submit" disabled={!configured || submitting}>
          {submitting ? "Iniciando sesión…" : "Iniciar sesión"}
        </button>
      </form>
    </main>
  );
}
