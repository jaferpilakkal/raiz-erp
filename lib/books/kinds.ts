import type { bookEntry } from "@/lib/db/schema";
import { FORMS, type FormKind } from "./forms";

export type EntryKind = (typeof bookEntry.$inferSelect)["kind"];

/** The kinds no Add form makes. */
const LABEL: Record<Exclude<EntryKind, FormKind>, string> = {
  person_paid: "Expense", // a form of its own until stage 1; now Record an expense, paid by a person
  settle: "Payout settled",
  bank_charge: "Bank charge",
  bank_interest: "Bank interest",
  adjustment: "Adjustment entry",
  reversal: "Reversal",
  opening: "Opening balances",
  fee: "Fee payment",
  fee_cancel: "Receipt cancelled",
  refund: "Refund",
  account_choice: "Account of a payment",
  cash_difference: "Cash difference",
  paid_by_other: "Paid by the other institution",
  transfer_in: "Transfer from the other institution",
  salary: "Salary",
  advance: "Salary advance",
  salary_paid: "Salaries paid",
};
/** The name of what happened, wherever an entry is listed: never the form's verb. */
export const entryLabel = (kind: EntryKind) =>
  kind in FORMS ? FORMS[kind as FormKind].entry : LABEL[kind as keyof typeof LABEL];

/** Money that left on the wrong day or account: HR and Fee collection keep what was paid as it is. */
const ADJUSTED = "Put right by an adjustment entry";
/** What Raiz posts by itself has no Reverse: what puts it right instead, or nothing when there is nothing to do. */
export const BY_RAIZ: Partial<Record<EntryKind, string>> = {
  opening: "Set in Setup & categories",
  fee: "Cancel in Fee collection",
  fee_cancel: "",
  refund: ADJUSTED,
  account_choice: "",
  cash_difference: "",
  paid_by_other: "Reversed where it was entered",
  transfer_in: "Reversed where it was entered",
  salary: "Put right by an arrear in HR",
  advance: ADJUSTED,
  salary_paid: ADJUSTED,
};
export const mayReverse = (kind: EntryKind) => kind !== "reversal" && !(kind in BY_RAIZ);
/** BY_RAIZ's note for one entry: a reversal, and a payment whose receipt is cancelled, have nothing left to put right. */
export const putRight = (kind: EntryKind, cancelled: boolean) =>
  kind === "reversal" || (kind === "fee" && cancelled) ? "" : BY_RAIZ[kind];

/** Which way an entry's money went, by the money accounts it left and reached. */
export type Moved = "in" | "out" | "between";
export const movedOf = (from: readonly string[], into: readonly string[]): Moved =>
  from.length ? (into.length ? "between" : "out") : into.length ? "in" : "between";

/** An entry in short facts: what, who, the category, and the money it left or reached. */
export const detailsOf = (e: {
  kind: EntryKind;
  what: string;
  /** The person who paid an expense with their own money. */
  paidBy?: string | null;
  who: readonly string[];
  categories: readonly string[];
  from: readonly string[];
  into: readonly string[];
}): string[] => [
  ...(e.what === entryLabel(e.kind) ? [] : [e.what]),
  ...e.who,
  ...(e.kind in BY_RAIZ ? [] : e.categories),
  ...(e.paidBy ? [`paid by ${e.paidBy}`] : []),
  ...e.from.map((m) => `from ${m}`),
  ...e.into.map((m) => `into ${m}`),
];
