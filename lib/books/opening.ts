import { MONTH_NAMES } from "@/lib/format";
import type { Open } from "./rules";

/**
 * What a row of the opening list can be: its side (1 what the school has, -1 what it owes) and whom it names: an outsider,
 * typed, or a person, picked from the directors and the staff (DR-64).
 */
export const OPENING_KINDS = {
  bills: { label: "Unpaid bill", side: -1, who: "outside" },
  deposits_paid: { label: "Deposit paid", side: 1, who: "outside" },
  deposits_held: { label: "Deposit held", side: -1, who: "outside" },
  customers: { label: "Owed by a customer", side: 1, who: "outside" },
  people_owe: { label: "Owed by a person", side: 1, who: "person" },
  owe_people: { label: "Owed to a person", side: -1, who: "person" },
  salaries_to_pay: { label: "Salaries to pay", side: -1, who: false },
  card_waiting: { label: "POS pending settlement", side: 1, who: false },
  nomod_waiting: { label: "Nomod pending settlement", side: 1, who: false },
  cheque_waiting: { label: "Cheque pending settlement", side: 1, who: false },
} as const;
export type OpeningKind = keyof typeof OPENING_KINDS;

/** What the last three were called before, kept as the text of the rows saved then. */
const EARLIER = ["Card money on its way", "Nomod money on its way", "Cheque on its way"];
/** What a row says of itself, beside its kind: nothing where its text is the kind's name, today's or an earlier one. */
export const ownText = (what: string | null, kind: OpeningKind) =>
  !what || what === OPENING_KINDS[kind].label || EARLIER.includes(what) ? "" : what;

/** An advance HR has paid out, with what the salaries took back of it and when. */
export type PaidAdvance = {
  id: string;
  staffId: string;
  who: string;
  fils: number;
  paidOn: string;
  parts: { on: string; fils: number }[];
};
/**
 * The advances paid out before the books start, with what is left of each on their first day (DR-65). What was taken
 * back since comes off in the books themselves; `started`, they never heard of it, so it is taken off here.
 */
export const advancesOn = (of: PaidAdvance[], goLive: string, started: boolean) =>
  of
    .filter((a) => a.paidOn < goLive)
    .map((a) => ({
      ...a,
      left: a.parts.reduce((left, p) => (started || p.on < goLive ? left - p.fils : left), a.fils),
    }))
    .filter((a) => a.left > 0);

const NAMED = new RegExp(`\\b(${MONTH_NAMES.map((m) => `${m.slice(0, 3)}(?:${m.slice(3)})?`).join("|")})\\b`, "i");
/** Whether a row of Salaries to pay can hold a month's: it names that month ("Salaries to pay, August"), or none. */
export function canHold(month: string, what: string): "named" | "unnamed" | false {
  const said = NAMED.exec(what)?.[1]!.slice(0, 3).toLowerCase();
  if (!said) return "unnamed";
  return said === MONTH_NAMES[Number(month.slice(5, 7)) - 1]!.slice(0, 3).toLowerCase() && "named";
}

/** `fils` of a month's salaries off what the opening list holds of them, the rows that name the month first. */
export function salariesOf(month: string, fils: number, typed: { item: string; what: string; fils: number }[]) {
  const pool = (["named", "unnamed"] as const).flatMap((how) => typed.filter((o) => canHold(month, o.what) === how));
  let left = fils;
  return pool.flatMap((o): Open[] => {
    const part = Math.min(left, Math.abs(o.fils));
    left -= part;
    return part ? [{ item: o.item, fils: part }] : [];
  });
}
