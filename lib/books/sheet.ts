// The sheet of a day, month, quarter, term or year (design README §1): what each entry moved, put in its rows and
// columns, so that opening and movements always come to the closing balance. Pure: no I/O; fils throughout.
import { nextMonth } from "./dates";

export type Cols = [cash: number, bank: number, pending: number];
export type Row = "income" | "expenses" | "other" | "transfers";
/**
 * One entry: what its money lines moved in each column, its income and its expenses with VAT, and what came into an
 * account (`into`), which is the amount a transfer shows in the list.
 */
export type Moved = { id: string; day: string; cols: Cols; income: number; expenses: number; into: number };

const none = (): Cols => [0, 0, 0];
const plus = (a: Cols, b: Cols): Cols => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const total = (c: Cols) => c[0] + c[1] + c[2];

/**
 * Income, expenses, then what is left of the movement (other) each take the columns that move their way, cash first;
 * what no column moves with goes to the one that moved most, cash when none did. What remains of the columns is a
 * transfer and adds up to 0. So a reversal mirrors its entry.
 */
export function rowsOf({ cols, income, expenses }: Moved): Record<Row, Cols> {
  const rows = { income: none(), expenses: none(), other: none(), transfers: [...cols] as Cols };
  const left = rows.transfers;
  const most = cols.reduce((m, c, n) => (Math.abs(c) > Math.abs(cols[m]!) ? n : m), 0);
  const amounts = [
    ["income", income],
    ["expenses", 0 - expenses],
    ["other", total(cols) - income + expenses],
  ] as const;
  for (const [row, amount] of amounts) {
    let rest = amount;
    const take = (n: number, part: number) => {
      rows[row][n]! += part;
      left[n]! -= part;
      rest -= part;
    };
    for (const n of [0, 1, 2])
      if (rest * left[n]! > 0) take(n, Math.sign(rest) * Math.min(Math.abs(rest), Math.abs(left[n]!)));
    if (rest) take(most, rest);
  }
  return rows;
}

/** What one account gave another: what came into an account, less what the other rows put into the columns. */
export function transferOf(m: Moved): number {
  const { transfers } = rowsOf(m);
  return m.cols.reduce((left, c, n) => left - Math.max(c - transfers[n]!, 0), m.into);
}

export type Sheet = { opening: Cols; rows: Record<Row, Cols>; closing: Cols; difference: number };
/**
 * `closing` is read from the accounts on its own; `difference` is what the movements do not explain, column by column:
 * 0, or a fault to show.
 */
export function sheetOf(opening: Cols, moved: Moved[], closing: Cols): Sheet {
  const rows = { income: none(), expenses: none(), other: none(), transfers: none() };
  for (const m of moved) {
    const of = rowsOf(m);
    for (const row of Object.keys(rows) as Row[]) rows[row] = plus(rows[row], of[row]);
  }
  const reached = Object.values(rows).reduce(plus, opening);
  return { opening, rows, closing, difference: closing.reduce((t, c, n) => t + Math.abs(c - reached[n]!), 0) };
}

/** A day or a month of a sheet; `expenses` is above zero for money spent. */
export type Part = { key: string; opening: number; income: number; expenses: number; other: number; closing: number };
/** The daily summary of a month: the days on which something moved; the monthly summary of a longer time: each month. */
export function partsOf(opening: number, moved: Moved[], by: "day" | "month", from: string, to: string): Part[] {
  const keyOf = (day: string) => (by === "day" ? day : day.slice(0, 7));
  const keys = new Set(moved.map((m) => keyOf(m.day)));
  if (by === "month") for (let m = keyOf(from); m <= keyOf(to); m = nextMonth(m)) keys.add(m);
  let balance = opening;
  return [...keys].sort().map((key) => {
    const own = moved.filter((m) => keyOf(m.day) === key);
    const sum = (of: (m: Moved) => number) => own.reduce((t, m) => t + of(m), 0);
    const [income, expenses] = [sum((m) => m.income), sum((m) => m.expenses)];
    const other = sum((m) => total(m.cols)) - income + expenses;
    const part = { key, opening: balance, income, expenses, other, closing: balance + income - expenses + other };
    balance = part.closing;
    return part;
  });
}

/** What the filter over a day's transactions shows. */
export const SHOWS = {
  income: "Income",
  expenses: "Expenses",
  other: "Other transactions",
  transfers: "Transfers",
} as const;
export type Show = keyof typeof SHOWS;
/** A row of the Transactions list; the four amounts are signed, null where the entry has none. */
export type Transaction = {
  id: string;
  type: string;
  reference: string;
  particulars: string;
  more?: string;
  /** A settlement: its line opens its entry, with the payments it covered. */
  opens?: boolean;
  mode: string;
} & Record<Show, number | null>;

/** The list as the screen and its print show it. */
export function shown(all: Transaction[], show?: Show) {
  const columns = show ? [show] : (Object.keys(SHOWS) as Show[]);
  const rows = show ? all.filter((t) => t[show] !== null) : all;
  const totals = Object.fromEntries(columns.map((c) => [c, rows.reduce((t, r) => t + (r[c] ?? 0), 0)]));
  return { title: show ? SHOWS[show] : "Transactions", rows, columns, totals: totals as Record<Show, number> };
}
