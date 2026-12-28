import { useEffect, useState } from "react";
import { getOrderFavorTrace, type OrderFavorTrace as Trace } from "../api/favorApi";
import { describeOrder, formatFavorAmount } from "../utils";

type OrderFavorTraceProps = {
  orderId: string;
  /** Changes whenever payments or balances change, to reload the trace. */
  reloadKey: string;
};

export function OrderFavorTrace({ orderId, reloadKey }: OrderFavorTraceProps) {
  const [trace, setTrace] = useState<Trace | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => setTrace(null), [orderId]);

  useEffect(() => {
    if (!orderId) return;
    let active = true;
    getOrderFavorTrace(orderId)
      .then((result) => {
        if (!active) return;
        setTrace(result);
        setFailed(false);
      })
      .catch(() => {
        if (active) setFailed(true);
      });
    return () => {
      active = false;
    };
  }, [orderId, reloadKey]);

  if (failed) {
    return <p className="table-message error" role="alert">No se pudo cargar el origen del saldo a favor.</p>;
  }
  if (!trace || (trace.generated <= 0 && trace.received.length === 0)) return null;

  return (
    <section className="favor-trace" aria-label="Rastreo del saldo a favor">
      {trace.received.length > 0 && (
        <div>
          <h3>Origen del saldo usado en este pedido</h3>
          <ul>
            {trace.received.map((item, index) => (
              <li key={`${item.paymentId}-${index}`}>
                <strong>{formatFavorAmount(item.amount)}</strong>{" "}
                {item.sourceOrderId !== null
                  ? `del ${describeOrder(item.sourceOrderId, item.internalNumber, item.sellDate)}`
                  : item.manualDescription !== null
                    ? `de saldo manual: ${item.manualDescription}`
                    : "sin origen registrado"}
                {item.isBackfill && <small> (origen estimado)</small>}
              </li>
            ))}
          </ul>
        </div>
      )}
      {trace.generated > 0 && (
        <div>
          <h3>Saldo generado por este pedido</h3>
          <p>
            Generado: <strong>{formatFavorAmount(trace.generated)}</strong> · Usado:{" "}
            <strong>{formatFavorAmount(trace.used)}</strong> · Disponible:{" "}
            <strong>{formatFavorAmount(trace.available)}</strong>
          </p>
          {trace.usedIn.length > 0 && (
            <ul>
              {trace.usedIn.map((item, index) => (
                <li key={`${item.paymentId}-${index}`}>
                  <strong>{formatFavorAmount(item.amount)}</strong> en el{" "}
                  {describeOrder(item.orderId, item.internalNumber, item.sellDate)}
                  {item.isBackfill && <small> (destino estimado)</small>}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </section>
  );
}
