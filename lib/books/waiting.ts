// Money the parents have paid that is not in the bank yet (A5), and the entry that settles it. Pure: no I/O.
import { move, settle, type Line, type Place } from "./rules";

export const WAITING = {
  card_waiting: { label: "Card (POS)", payout: "Card payout" },
  nomod_waiting: { label: "Nomod", payout: "Nomod payout" },
  cheque_waiting: { label: "Cheque", payout: "Cheque cleared" },
} as const;
export type WaitingKey = keyof typeof WAITING;
export const WAITING_KEYS = Object.keys(WAITING) as [WaitingKey, ...WaitingKey[]];

/** One payment on its way; a minus is one cancelled after its payout, which the next payout takes back. */
export type Waiting = {
  item: string;
  key: WaitingKey;
  day: string;
  no: string;
  reference: string | null;
  fils: number;
  /** Nomod's fee on this payment, where Nomod said it (paid online); none on any other. */
  feeFils?: number | null;
};

/**
 * One online payment's fee over its children's payments, in proportion to their amounts, in fils: the remainder goes to
 * the last, so the shares always add up to the fee.
 */
export function shareFee(feeFils: number, amounts: number[]): number[] {
  const whole = amounts.reduce((sum, a) => sum + a, 0);
  const shares = amounts.map((a) => Math.floor((feeFils * a) / whole));
  if (shares.length) shares[shares.length - 1]! += feeFils - shares.reduce((sum, s) => sum + s, 0);
  return shares;
}

/**
 * What a Nomod payout most likely brought (A5): the ticked payments less the fees Nomod told of them. A payment whose fee
 * is not known counts whole, and `unknown` says how many. Null when no fee is known: nothing to offer.
 */
export function netOf(covered: Waiting[]): { fils: number | null; unknown: number } {
  const known = covered.filter((w) => w.feeFils != null);
  return {
    fils: known.length ? total(covered) - known.reduce((sum, w) => sum + w.feeFils!, 0) : null,
    unknown: covered.filter((w) => w.fils > 0 && w.feeFils == null).length,
  };
}

/** Card and Nomod money is late after this many days (§2.6); a cheque clears when it clears. */
const LATE_AFTER = 5;
export const daysTo = (today: string, day: string) => (Date.parse(today) - Date.parse(day)) / 86_400_000;
export const isLate = (w: Waiting, today: string) => w.key !== "cheque_waiting" && daysTo(today, w.day) > LATE_AFTER;
const total = (items: { fils: number }[]) => items.reduce((sum, w) => sum + w.fils, 0);

export function oldest(items: Waiting[], today: string) {
  const first = items.reduce<Waiting | null>((old, w) => (old && old.day <= w.day ? old : w), null);
  return { fils: total(items), days: first && daysTo(today, first.day), late: !!first && isLate(first, today) };
}

/** The list: a row for each day and kind, a cheque by itself, the oldest first. */
export function byDay(items: Waiting[], today: string) {
  const rows = new Map<string, Waiting[]>();
  for (const w of items) {
    const row = [w.day, w.key, w.fils < 0, w.key === "cheque_waiting" && w.item].join();
    rows.set(row, [...(rows.get(row) ?? []), w]);
  }
  return [...rows]
    .map(([id, of]) => {
      const [{ day, key, no, reference, fils }] = of;
      const count = `${of.length} receipt${of.length > 1 ? "s" : ""}`;
      const cheque = reference ? `${no}, cheque ${reference}` : no;
      return {
        id,
        items: of.map((w) => w.item),
        day,
        key,
        receipts: fils < 0 ? `${count} cancelled after ${of.length > 1 ? "their" : "its"} payout` : key === "cheque_waiting" ? cheque : count, // prettier-ignore
        fils: total(of),
        ...{ days: daysTo(today, day), late: oldest(of, today).late },
      };
    })
    .sort((a, z) => a.day.localeCompare(z.day));
}

/** What a payout most likely covers: the payments of the oldest day, and whatever has to be taken back. */
export function suggested(items: Waiting[]): string[] {
  const paid = items.filter((w) => w.fils > 0);
  const first = paid.reduce<string | null>((day, w) => (day && day <= w.day ? day : w.day), null);
  return [...paid.filter((w) => w.day === first), ...items.filter((w) => w.fils < 0)].map((w) => w.item);
}

/** The entry of a payout or a cleared cheque; with no payment chosen, the money waits in To check under its note. */
export function payoutLines(
  key: WaitingKey,
  covered: Waiting[],
  arrived: number,
  into: Place,
  note?: string,
): Line[] | null {
  if (covered.length)
    return (key === "cheque_waiting" || !arrived) && arrived !== total(covered) ? null : settle(covered, arrived, into);
  if (key === "cheque_waiting" || !arrived || !note || "item" in into) return null;
  return move({ opens: { key: "to_check", what: WAITING[key].payout, note } }, into, arrived);
}
