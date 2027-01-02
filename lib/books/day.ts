// What one day's close shows (A4): where the cash of a box came from and went, and each collector's receipts.
import type { payment } from "@/lib/db/schema";
import { formatFils } from "@/lib/format";
import type { EntryKind } from "./kinds";

/** One entry's effect on a box; `other` names the account on its other side. */
export type BoxMove = { kind: EntryKind; what: string; fils: number; other: string | null; who?: string | null };

/** Fee collection's entries are one row per kind; the rest are named one by one. */
const COUNTED = {
  fee: ["Cash received:", "fee payment"],
  refund: ["Cash paid back:", "refund"],
  fee_cancel: ["Cash paid back:", "cancelled receipt"],
} as const;
const isCounted = (kind: EntryKind): kind is keyof typeof COUNTED => kind in COUNTED;

function label({ kind, what, fils, other, who }: BoxMove): string {
  if (kind === "opening") return what;
  if (kind === "reversal") return `Reversed: ${what}`;
  if (kind === "to_person" && who) return `Given to ${who}`;
  if (kind === "transfer") return `${fils < 0 ? "Taken to" : "Taken from"} ${other}`;
  return `${fils < 0 ? "Cash spent" : "Cash received"}: ${what}`;
}

/** The rows that add up to what the box should hold. */
export function boxRows(morning: number, moves: BoxMove[]): { label: string; fils: number }[] {
  const counted = (Object.keys(COUNTED) as (keyof typeof COUNTED)[]).flatMap((kind) => {
    const of = moves.filter((m) => m.kind === kind);
    const [verb, noun] = COUNTED[kind];
    return of.length
      ? [{ label: `${verb} ${of.length} ${noun}${of.length > 1 ? "s" : ""}`, fils: of.reduce((s, m) => s + m.fils, 0) }]
      : [];
  });
  return [
    { label: "Opening balance", fils: morning },
    ...counted,
    ...moves.filter((m) => !isCounted(m.kind)).map((m) => ({ label: label(m), fils: m.fils })),
  ];
}

export type Mode = (typeof payment.$inferSelect)["mode"];
export type Received = { collectorId: string; collector: string; mode: Mode; fils: number };
/** Nomod and account transfer have nothing to hand over: they are checked when settled or matched. */
const HANDED_OVER: Mode[] = ["cash", "pos"];
const ORDER: Mode[] = ["cash", "pos", "nomod", "account_transfer", "cheque", "other"];

export type CollectorRow = Received & { key: string; counted: boolean };
export function collectorRows(received: Received[]): CollectorRow[] {
  const rows = new Map<string, CollectorRow>();
  for (const r of received) {
    const key = `${r.collectorId} ${r.mode}`;
    const row = rows.get(key) ?? { ...r, key, fils: 0, counted: HANDED_OVER.includes(r.mode) };
    rows.set(key, { ...row, fils: row.fils + r.fils });
  }
  return [...rows.values()].sort(
    (a, z) => a.collector.localeCompare(z.collector) || ORDER.indexOf(a.mode) - ORDER.indexOf(z.mode),
  );
}

/** What of a count sent to the super admin still holds: a box whose expected cash has moved since is counted again. */
export const stillCounted = <C extends { shown: number }>(
  sent: Record<string, C>,
  boxes: { id: string; shouldHold: number }[],
): Record<string, C> =>
  Object.fromEntries(boxes.flatMap((b) => (sent[b.id]?.shown === b.shouldHold ? [[b.id, sent[b.id]]] : [])));

/** "Short 50.00", "Over 50.00" or "Matches": what was counted less what it should be. */
export const differenceText = (fils: number) =>
  fils === 0 ? "Matches" : `${fils < 0 ? "Short" : "Over"} ${formatFils(Math.abs(fils))}`;

export type Difference = { box: string; fils: number };
/** "Cash in hand short 50.00, Petty cash over 10.00". */
export const differencesText = (of: Difference[]) =>
  of.map((d) => `${d.box} ${differenceText(d.fils).toLowerCase()}`).join(", ");
