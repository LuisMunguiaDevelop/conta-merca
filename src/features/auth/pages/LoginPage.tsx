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
        <h1>Welcome back</h1>
        <p className="lede">Sign in with your email and password.</p>

        {!configured && (
          <p className="banner" role="status">
            The app is missing its connection settings. Add the API key, then
            restart.
          </p>
        )}

        <label>
          Email
          <input
            type="email"
            name="email"
            autoComplete="username"
            autoFocus={!email}
            placeholder="you@example.com"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            required
            disabled={!configured || submitting}
          />
        </label>

        <label>
          Password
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
              {showPassword ? "Hide" : "Show"}
            </button>
          </span>
        </label>

        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}

        <button type="submit" disabled={!configured || submitting}>
          {submitting ? "Signing in…" : "Sign in"}
        </button>
      </form>
    </main>
  );
}
