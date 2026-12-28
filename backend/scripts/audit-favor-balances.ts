import { neonPool } from "../infrastructure/database/neon.js";

// Read-only check: compares each client's balance with what orders generated and used.
const client = await neonPool.connect();
try {
  await client.query("BEGIN TRANSACTION READ ONLY");
  const result = await client.query(`
    WITH generated AS (
      SELECT o.client_id, SUM(c.credited_amount) AS amount
      FROM public.order_favor_credits c JOIN public.orders o ON o.id = c.order_id
      GROUP BY o.client_id
    ), used AS (
      SELECT o.client_id, SUM(p.amount) AS amount
      FROM public.payments p JOIN public.orders o ON o.id = p."order"
      WHERE UPPER(BTRIM(COALESCE(p.type, ''))) = 'SALDO A FAVOR APLICADO'
      GROUP BY o.client_id
    )
    SELECT c.id, c.favor_balance::text AS balance,
           COALESCE(g.amount, 0)::text AS generated,
           COALESCE(u.amount, 0)::text AS used,
           (COALESCE(c.favor_balance, 0) + COALESCE(u.amount, 0) - COALESCE(g.amount, 0))::text AS manual
    FROM public.clients c
    LEFT JOIN generated g ON g.client_id = c.id
    LEFT JOIN used u ON u.client_id = c.id
    WHERE COALESCE(c.favor_balance, 0) <> 0 OR g.amount IS NOT NULL OR u.amount IS NOT NULL
    ORDER BY c.id`);
  console.table(result.rows);
  const inconsistent = result.rows.filter((row) => Number(row.manual) < 0);
  console.log(inconsistent.length === 0
    ? "All balances reconcile."
    : `Clients that do not reconcile: ${inconsistent.map((row) => row.id).join(", ")}`);
  await client.query("ROLLBACK");
} finally {
  client.release();
  await neonPool.end();
}
