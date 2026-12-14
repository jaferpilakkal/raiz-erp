// What is owed and how old it is (A6), and an account's, supplier's or person's book (A7). Pure: no I/O.
import type { EntryKind } from "./kinds";
import type { AccountKey } from "./rules";

export type Owed = {
  item: string;
  key: AccountKey;
  partyId: string | null;
  who: string | null;
  /** A staff member or a director is said to be one; a supplier is not. */
  kind: "outside" | "director" | "staff" | "institution" | null;
  what: string;
  reference: string | null;
  dueOn: string | null;
  openedOn: string;
  /** It was there already when Accounts started, so nobody knows how old it is. */
  atStart: boolean;
  fils: number;
};

export const AGES = { under30: "Under 30 days", "30to60": "30 to 60 days", over60: "Over 60 days" } as const;
export type Age = keyof typeof AGES;
const ageOf = (days: number): Age => (days < 30 ? "under30" : days <= 60 ? "30to60" : "over60");

const DEPOSIT: Partial<Record<AccountKey, string>> = { deposits_paid: "Deposit paid", deposits_held: "Deposit held" };

/** The list as it is read, of one age or all; the amounts without their side. */
export const owedRows = (items: Owed[], today: string, age?: Age) =>
  items
    .map((o) => ({ ...o, days: (Date.parse(today) - Date.parse(o.openedOn)) / 86_400_000 }))
    .filter((o) => !age || ageOf(o.days) === age)
    .map(({ days, ...o }) => {
      const deposit = DEPOSIT[o.key];
      return {
        ...o,
        for: deposit && o.what !== deposit ? `${deposit}: ${o.what}` : o.what,
        age: o.atStart ? "from go-live" : `${days} day${days === 1 ? "" : "s"}`,
        fils: Math.abs(o.fils),
      };
    });

/** An entry's effect on the book, with the sign of the books: more than zero is money or value that came to it. */
export type BookEntry = { id: string; date: string; kind: EntryKind; late: boolean; details: string[]; fils: number };
export type BookRow = BookEntry & {
  balance: number;
  /** How many fee payments this row adds up, when they are more than one. */
  receipts?: number;
};

/**
 * The rows of a book in the order they count, the day's fee payments as one, and the balance after each. `sign` is -1
 * for what grows on the other side: income, and what the school owes.
 */
export function bookRows(broughtForward: number, entries: BookEntry[], sign: 1 | -1) {
  const rows: Omit<BookRow, "balance">[] = [];
  for (const e of entries) {
    const same = e.kind === "fee" && rows.find((r) => r.kind === "fee" && r.date === e.date);
    if (same) {
      same.fils += e.fils;
      same.receipts = (same.receipts ?? 1) + 1;
    } else rows.push({ ...e });
  }
  let balance = broughtForward * sign;
  const read = rows.map((r): BookRow => ({ ...r, fils: r.fils * sign, balance: (balance += r.fils * sign) }));
  return { forward: broughtForward * sign, rows: read, closing: balance };
}
