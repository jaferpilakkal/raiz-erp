// Money the parents have paid that is not in the bank yet (A5), and the entry that settles it. Pure: no I/O.
import { move, settle, type Line, type Place } from "./rules";

export const WAITING = {
  nomod_waiting: { label: "Nomod", one: "Nomod" },
  card_waiting: { label: "POS", one: "POS" },
  cheque_waiting: { label: "Cheques", one: "Cheque" },
} as const;
export type WaitingKey = keyof typeof WAITING;
export const WAITING_KEYS = Object.keys(WAITING) as [WaitingKey, ...WaitingKey[]];
export const settlementOf = (key: WaitingKey) => `${WAITING[key].one} settlement`;

/** One payment not settled yet; a minus is a refund, or one cancelled after it was settled: the next settlement takes it back. */
export type Waiting = {
  item: string;
  key: WaitingKey;
  day: string;
  no: string;
  reference: string | null;
  /** Whose payment it is, and their class; null for an amount of the opening list. */
  student: string | null;
  className: string | null;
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
export const total = (items: { fils: number }[]) => items.reduce((sum, w) => sum + w.fils, 0);

/** What a payout most likely covers: the payments of the oldest day, and whatever has to be taken back. */
export function suggested(items: Waiting[]): string[] {
  const paid = items.filter((w) => w.fils > 0);
  const first = paid.reduce<string | null>((day, w) => (day && day <= w.day ? day : w.day), null);
  return [...paid.filter((w) => w.day === first), ...items.filter((w) => w.fils < 0)].map((w) => w.item);
}

/** The entry of a payout or a cleared cheque; with no payment chosen, the money waits in Unmatched under its note. */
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
  return move({ opens: { key: "to_check", what: settlementOf(key), note } }, into, arrived);
}
