import { useEffect, useState } from "react";

const FEEDBACK_DURATION_MS = 2000;

/** Plain amount for chat messages: no thousands separator, cents only when needed. */
function formatPlainAmount(amount: number) {
  return Number.isInteger(amount) ? String(amount) : amount.toFixed(2);
}

export function CopyPendingBalanceButton({ amount }: { amount: number }) {
  const [status, setStatus] = useState<"idle" | "copied" | "error">("idle");
  const message = `pendiente $${formatPlainAmount(amount)}`;

  useEffect(() => {
    if (status === "idle") return;
    const timeout = window.setTimeout(() => setStatus("idle"), FEEDBACK_DURATION_MS);
    return () => window.clearTimeout(timeout);
  }, [status]);

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(message);
      setStatus("copied");
    } catch {
      setStatus("error");
    }
  }

  const label =
    status === "copied"
      ? "Mensaje copiado"
      : status === "error"
        ? "No se pudo copiar"
        : `Copiar «${message}»`;

  return (
    <button
      type="button"
      className={`copy-balance-button ${status}`}
      title={label}
      aria-label={label}
      onClick={() => void handleCopy()}
    >
      <svg aria-hidden="true" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        {status === "copied" ? (
          <path d="m5 12 5 5L20 7" />
        ) : status === "error" ? (
          <path d="M6 6l12 12M18 6 6 18" />
        ) : (
          <>
            <rect x="9" y="9" width="11" height="11" rx="2" />
            <path d="M5 15H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v1" />
          </>
        )}
      </svg>
    </button>
  );
}
