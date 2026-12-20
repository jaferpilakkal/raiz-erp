/** The accounts Raiz itself posts to (`book_account.key`), made with every institution; an integration test keeps them equal. */
export const ACCOUNT_KEYS = [
  "cash",
  "card_waiting",
  "nomod_waiting",
  "cheque_waiting",
  "to_check",
  "customers",
  "people_owe",
  "other_owes",
  "deposits_paid",
  "prepaid",
  "vat_reclaim",
  "bills",
  "owe_people",
  "deposits_held",
  "owe_other",
  "vat_owed",
  "salaries_to_pay",
  "opening",
  "fees",
  "others",
  "refund",
  "salary",
  "card_fees",
  "bank_charges",
  "cash_over_short",
  "vat_difference",
] as const;
export type AccountKey = (typeof ACCOUNT_KEYS)[number];

/** An open item an entry starts: a bill, a debt, a deposit, a payment on its way. Its side is its line's sign. */
export type NewItem = {
  /** Its id, where whoever posts it keeps it: an advance on the opening list. */
  id?: string;
  key: AccountKey;
  what: string;
  partyId?: string;
  dueOn?: string;
  reference?: string;
  note?: string;
  paymentId?: string;
  refundId?: string;
};
/** Where one side of an entry sits: an account by Raiz's key or by id, an open item, or one the entry starts. */
export type Place = { key: AccountKey } | { account: string } | { item: string } | { opens: NewItem };
/** Plus is where the money or value went, minus where it came from; an entry's lines add up to zero. */
export type Line = { at: Place; fils: number };
/** An open item with its balance: plus is owed to the school, minus owed by it. */
export type Open = { item: string; fils: number };
export type Bill = { beforeVat: number; vat: number; deduction: number; extra: number };

export const entry = (...lines: [Place, number][]): Line[] =>
  lines.filter(([, fils]) => fils !== 0).map(([at, fils]) => ({ at, fils }));
export const total = (open: { fils: number }[]) => open.reduce((sum, o) => sum + o.fils, 0);

/** The client's sheet: net = before VAT + VAT − deduction + extra, what leaves the account; the category counts it less the VAT. */
export function billTotals({ beforeVat, vat, deduction, extra }: Bill) {
  const cost = beforeVat - deduction + extra;
  return { net: cost + vat, cost };
}

/** `fils` off the open items, in the order given. */
function off(open: Open[], fils: number): [Place, number][] {
  let left = fils;
  return open.map((o) => {
    const part = Math.min(left, Math.abs(o.fils));
    left -= part;
    return [{ item: o.item }, -Math.sign(o.fils) * part];
  });
}

/**
 * Record an expense, Record a bill to pay later, the other half of Pay for the other institution; turned round, Get
 * money back from a supplier. Paid by a person, what they `hold` of the school's money comes off first.
 */
export function expense(bill: Bill, category: Place, from: Place, hold: Open[] = []): Line[] {
  const { net, cost } = billTotals(bill);
  const first = Math.min(net, total(hold));
  return entry([category, cost], [{ key: "vat_reclaim" }, bill.vat], ...off(hold, first), [from, first - net]);
}

/** A fee, Receive income, Record income to collect later. */
export const income = (beforeVat: number, vat: number, category: Place, into: Place): Line[] =>
  entry([into, beforeVat + vat], [category, -beforeVat], [{ key: "vat_owed" }, -vat]);

export const refund = (beforeVat: number, vat: number, from: Place): Line[] =>
  entry([{ key: "refund" }, beforeVat], [{ key: "vat_owed" }, vat], [from, -beforeVat - vat]);

/**
 * Pay VAT to the government; with `paid` below zero, Receive a VAT refund. The months ticked are settled whole, whatever
 * the return says, and the gap between it and the books is the VAT difference (the client, 18 Dec 2026).
 */
export const settleVat = (months: { owed: number; reclaim: number }[], paid: number, money: Place): Line[] => {
  const owed = months.reduce((sum, m) => sum + m.owed, 0);
  const reclaim = months.reduce((sum, m) => sum + m.reclaim, 0);
  return entry(
    [{ key: "vat_owed" }, owed],
    [{ key: "vat_difference" }, paid - (owed - reclaim)],
    [{ key: "vat_reclaim" }, -reclaim],
    [money, -paid],
  );
};

/** Transfer, Give money to a person, Pay a deposit, Take a deposit, an advance, a payout nothing matches. */
export const move = (from: Place, to: Place, fils: number): Line[] => entry([to, fils], [from, -fils]);

/**
 * Pay a bill, Repay a person, Return a deposit, Receive income owed, Get money back from a person, Get a deposit back:
 * `fils` off the open items in the order given, against a money account. Null when that is more than they come to.
 */
export function payOff(open: Open[], fils: number, money: Place): Line[] | null {
  const sign = Math.sign(total(open));
  if (fils > Math.abs(total(open))) return null;
  return entry(...off(open, fils), [money, sign * fils]);
}

/** The payments a payout covers, each taken off in full, and the provider's fee: what they come to less what arrived. */
export function settle(covered: Open[], arrived: number, into: Place): Line[] | null {
  const fee = total(covered) - arrived;
  if (fee < 0) return null;
  return entry(
    [into, arrived],
    [{ key: "card_fees" }, fee],
    ...covered.map((o): [Place, number] => [{ item: o.item }, -o.fils]),
  );
}

/**
 * Counted less what the box should hold. The difference stays open, so that a purchase found later can be set against a
 * shortage, and a receipt recorded late against a surplus (§2.8).
 */
export const cashDifference = (box: Place, fils: number, what: string): Line[] =>
  entry([box, fils], [{ opens: { key: "cash_over_short", what } }, -fils]);

/** Cash of a day already counted is in that day's difference: what is open of it is set off first, the box moves by the rest. */
export function againstDifference(lines: Line[], difference: Open | null): Line[] {
  return lines.flatMap((l) => {
    if (!difference || !("key" in l.at) || l.at.key !== "cash" || l.fils * difference.fils >= 0) return [l];
    const part = Math.sign(l.fils) * Math.min(Math.abs(l.fils), Math.abs(difference.fils));
    return entry([{ item: difference.item }, part], [l.at, l.fils - part]);
  });
}

/** A month's salaries finalized: `gross` before advances come off, each advance recovered, the rest still `owed` (§2.6). */
export const salary = (gross: number, recovered: Open[], owed: Place): Line[] =>
  entry([{ key: "salary" }, gross], ...recovered.map((o): [Place, number] => [{ item: o.item }, -o.fils]), [
    owed,
    total(recovered) - gross,
  ]);

/** The balances typed at go-live; the rest is the school's own money (§2.13). */
export const opening = (lines: Line[]): Line[] => [...lines, ...entry([{ key: "opening" }, -total(lines)])];

export const opposite = <L extends { fils: number }>(lines: L[]): L[] => lines.map((l) => ({ ...l, fils: -l.fils }));
