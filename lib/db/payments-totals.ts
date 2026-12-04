// The Payments log's summary strip (F6): received by method (money in only), refunds, and the period's net, in whole
// dirhams. A row with no amount (a cancelled receipt, a cancellation) counts nowhere; a refund is a negative amount.
export type TotalsRow = { kind: "payment" | "refund" | "cancellation"; mode: string; amount: number | null };

export function logTotals<M extends string>(rows: readonly TotalsRow[], modes: readonly M[]) {
  const byMode = Object.fromEntries(modes.map((m) => [m, 0])) as Record<M, number>;
  let received = 0;
  let refunds = 0;
  for (const r of rows) {
    if (r.amount === null) continue;
    if (r.kind === "refund") refunds -= r.amount;
    else {
      received += r.amount;
      byMode[r.mode as M] += r.amount;
    }
  }
  return { received, refunds, net: received - refunds, byMode };
}
