import { useEffect, useState } from "react";
import { getClientFavorSources, removeManualFavorCredit, type FavorSource } from "../api/favorApi";
import { describeOrder, formatFavorAmount } from "../utils";

type ClientFavorSourcesProps = {
  clientId: string;
  balance: number;
  disabled: boolean;
  onBalanceChange: (clientId: string, balance: number) => void;
};

export function ClientFavorSources({ clientId, balance, disabled, onBalanceChange }: ClientFavorSourcesProps) {
  const [sources, setSources] = useState<FavorSource[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [removingId, setRemovingId] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    getClientFavorSources(clientId)
      .then((result) => {
        if (!active) return;
        setSources(result);
        setError(null);
      })
      .catch(() => {
        if (active) setError("No se pudo cargar el detalle del saldo a favor.");
      });
    return () => {
      active = false;
    };
  }, [clientId, balance]);

  async function handleRemove(source: FavorSource) {
    if (source.manualCreditId === null) return;
    if (!window.confirm(`¿Eliminar el saldo manual de ${formatFavorAmount(source.generated)} (${source.description})?`)) return;
    setRemovingId(source.manualCreditId);
    setError(null);
    try {
      const { clientBalance } = await removeManualFavorCredit(source.manualCreditId);
      setSources((current) => current.filter((item) => item.manualCreditId !== source.manualCreditId));
      onBalanceChange(clientId, clientBalance);
    } catch (removeError) {
      setError(removeError instanceof Error ? removeError.message : "No se pudo eliminar el saldo.");
    } finally {
      setRemovingId(null);
    }
  }

  const available = sources.filter((source) => source.available > 0);
  if (!error && available.length === 0) return null;

  return (
    <section className="favor-trace" aria-label="Detalle del saldo a favor">
      <h3>Saldo disponible por origen</h3>
      {error && <p className="error" role="alert">{error}</p>}
      <ul>
        {available.map((source) => (
          <li key={source.manualCreditId !== null ? `m${source.manualCreditId}` : `o${source.sourceOrderId}`}>
            <strong>{formatFavorAmount(source.available)}</strong>{" "}
            {source.sourceOrderId !== null
              ? `del ${describeOrder(source.sourceOrderId, source.internalNumber, source.sellDate)}`
              : `de saldo manual: ${source.description}`}
            {source.used > 0 && <small> (de {formatFavorAmount(source.generated)})</small>}
            {source.manualCreditId !== null && source.used === 0 && (
              <button
                type="button"
                className="ghost favor-trace-remove"
                onClick={() => void handleRemove(source)}
                disabled={disabled || removingId !== null}
              >
                {removingId === source.manualCreditId ? "Eliminando…" : "Eliminar"}
              </button>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
