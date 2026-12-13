// What is left this year, told once (round 13c.1): the year's balance is total − paid, which counts a term paid above
// its total against the other terms. `overpaid` is that money (a term's paid above its total, not yet carried or
// refunded), so Pending now + Still to come − overpaid = the balance F3 caps a payment at. Pure, whole dirhams.
export type TermMoney = { n: number; total: number; paid: number; due: boolean };

export function yearBalance(terms: readonly TermMoney[]) {
  const owed = (t: TermMoney) => Math.max(t.total - t.paid, 0);
  const over = terms.filter((t) => t.paid > t.total);
  return {
    dueNow: terms.filter((t) => t.due).reduce((s, t) => s + owed(t), 0),
    toCome: terms.filter((t) => !t.due).reduce((s, t) => s + owed(t), 0),
    overpaid: over.reduce((s, t) => s + (t.paid - t.total), 0),
    /** The terms still holding overpaid money, for the sentence that names them. */
    overpaidTerms: over.map((t) => t.n),
    balance: terms.reduce((s, t) => s + t.total - t.paid, 0),
  };
}
