// The reports (A9), worked out from the sums of the books' lines: plus is where money or value went, minus where it came
// from, and everything adds up to zero. Pure: no I/O. The screen and the export read the same rows.
import { formatDate, formatMonth } from "@/lib/format";
import { monthEnd, nextMonth, yearStart } from "./dates";
import { FORMS } from "./forms";

/** The reports of A9, by the name in their address. */
export const REPORTS = {
  "profit-and-loss": "Profit and loss",
  "trial-balance": "Trial balance",
  "balance-sheet": "Balance sheet",
  "vat-summary": "VAT summary",
  "day-close-history": "Day close history",
} as const;
export type ReportName = keyof typeof REPORTS;
export const isReport = (name: string): name is ReportName => Object.hasOwn(REPORTS, name);
/** Those about one day; the others are about a time. */
export const ON_A_DAY: readonly ReportName[] = ["trial-balance", "balance-sheet"];

type AccountType =
  "cash" | "bank" | "petty_cash" | "waiting" | "to_check" | "owed_to" | "owed_by" | "own" | "income" | "expense";
/** What one account's lines of one month come to. */
export type Sum = {
  institutionId: string;
  key: string | null;
  name: string;
  type: AccountType;
  sort: number;
  month: string;
  fils: number;
  /** The VAT its entries put in VAT owed and VAT to reclaim: on income and expenses only (`resultSums`). */
  vat?: number;
  /** They settle VAT with the government: a payment, or a refund. `fils` is the VAT difference alone. */
  settled?: keyof typeof SETTLED | null;
};
/** What settling VAT counts as with the VAT in the figures: the whole payment an expense, the whole refund income. */
const SETTLED = {
  vat_paid: { key: "vat_paid", name: "VAT paid to the government", type: "expense", sort: 9998 },
  vat_refunded: { key: "vat_refund", name: "VAT refund", type: "income", sort: 9998 },
} as const;
/** The same sums with the VAT in them: money received and money spent, as the client reads them (18 Dec 2026). */
export const includingVat = (sums: Sum[]): Sum[] =>
  sums.map((s) => ({ ...s, ...(s.settled && SETTLED[s.settled]), fils: s.fils + (s.vat ?? 0) }));
/** What "VAT on the expense" leaves: the expenses whose VAT tick was on, or off. */
export const TICKS = { with: "With VAT", no: "No VAT" } as const;
export type Tick = keyof typeof TICKS;

/** `text` stands in the amounts' place: what became of each month's VAT. */
export type ReportRow = { label: string; fils: (number | null)[]; total?: boolean; small?: boolean; text?: string[] };
export type Report = { columns: string[]; rows: ReportRow[] };

// in the order the reports list them
const TYPES: AccountType[] = ["cash", "bank", "petty_cash", "waiting", "to_check", "owed_to", "owed_by", "own", "income", "expense"]; // prettier-ignore
const total = (sums: { fils: number }[]) => sums.reduce((t, s) => t + s.fils, 0);
const ofType = (sums: Sum[], ...types: AccountType[]) => sums.filter((s) => types.includes(s.type));
/** −0 is 0: an amount turned round never prints as minus nothing. */
const minus = (fils: number) => 0 - fils;

/** The accounts in their order, the same account of two institutions as one. */
function byAccount(sums: Sum[]): { key: string | null; name: string; type: AccountType; sums: Sum[] }[] {
  const found = new Map<string, Sum[]>();
  for (const s of sums) {
    const same = s.key ?? `${s.type} ${s.name.toLowerCase()}`;
    found.set(same, [...(found.get(same) ?? []), s]);
  }
  return [...found.values()]
    .sort(
      ([a], [b]) => TYPES.indexOf(a.type) - TYPES.indexOf(b.type) || a.sort - b.sort || a.name.localeCompare(b.name),
    ) // prettier-ignore
    .map((s) => ({ key: s[0].key, name: s[0].name, type: s[0].type, sums: s }));
}

/** Each month from one day to another, a part of one by its days: "Sep 2027", "1 to 14 Oct 2027". */
export function monthColumns(from: string, to: string): { month: string; label: string }[] {
  const columns = [];
  for (let month = from.slice(0, 7); month <= to.slice(0, 7); month = nextMonth(month)) {
    const first = from > `${month}-01` ? from : `${month}-01`;
    const last = to < monthEnd(month) ? to : monthEnd(month);
    const whole = first === `${month}-01` && last === monthEnd(month);
    const label = whole ? formatMonth(month) : first === last ? formatDate(first) : `${Number(first.slice(8))} to ${formatDate(last)}`; // prettier-ignore
    columns.push({ month, label });
  }
  return columns;
}

/**
 * Income and expenses by category and month, with the VAT inside them told apart below; the sums are those of the days
 * asked about. `onlyExpenses`: they are some of the expenses, so there is no profit to show.
 */
export function profitAndLoss(
  counted: Sum[],
  from: string,
  to: string,
  { withoutVat = false, onlyExpenses = false } = {},
): Report {
  const months = monthColumns(from, to);
  const sums = withoutVat ? counted : includingVat(counted);
  const read = (of: Sum[], sign: 1 | -1) => {
    const each = months.map((m) => sign * total(of.filter((s) => s.month === m.month)) + 0);
    return months.length > 1 ? [...each, sign * total(of) + 0] : each;
  };
  const group = (type: "income" | "expense", label: string, sign: 1 | -1): ReportRow[] => [
    ...byAccount(ofType(sums, type))
      .map((a) => ({ label: a.name, fils: read(a.sums, sign) }))
      .filter((r) => r.fils.some((f) => f !== 0)),
    { label, fils: read(ofType(sums, type), sign), total: true },
  ];
  const inside = (type: "income" | "expense", label: string, sign: 1 | -1): ReportRow[] => {
    const without = ofType(counted, type).map((s) => ({ ...s, fils: minus(s.fils) }));
    return withoutVat ? [] : [{ label, fils: read([...ofType(sums, type), ...without], sign), small: true }];
  };
  const expenses = group("expense", "Expenses", 1);
  const insideExpenses = inside("expense", "VAT inside expenses", 1);
  return {
    columns: [...months.map((m) => m.label), ...(months.length > 1 ? ["Total"] : [])],
    rows: onlyExpenses
      ? [...expenses, ...insideExpenses]
      : [
          ...group("income", "Income", -1),
          ...expenses,
          { label: "Profit", fils: read(ofType(sums, "income", "expense"), -1), total: true },
          ...inside("income", "VAT inside income", -1),
          ...insideExpenses,
        ],
  };
}

/** What two institutions owe each other, as far as both books say so: one half may be dated later than the other. */
const between = (sums: Sum[]) =>
  Math.max(
    Math.min(
      total(sums.filter((s) => s.key === "other_owes")),
      minus(total(sums.filter((s) => s.key === "owe_other"))),
    ),
    0,
  );
/** An institution a report is about: when its books started, and the month its financial year starts in. */
export type ReportOf = { id: string; name: string; goLive?: string; yearMonth?: number };
const KEPT = "Profit kept from earlier years";
/** Income and expenses of the years before the one `on` is in, each institution's by its own year: decision 11, nothing is posted at the year's end. */
function isEarlier(on: string, institutions: ReportOf[]) {
  const from = new Map(institutions.map((i) => [i.id, yearStart(on, i.yearMonth).slice(0, 7)]));
  return (s: Sum) => (s.type === "income" || s.type === "expense") && s.month < from.get(s.institutionId)!;
}

/** Every account with a balance on the day, in the outside accountant's words; the sums are those up to it. */
export function trialBalance(sums: Sum[], on: string, institutions: ReportOf[]): Report {
  const earlier = isEarlier(on, institutions);
  const shared = institutions.length > 1 ? between(sums) : 0;
  const balances = byAccount(sums.filter((s) => !earlier(s))).map((a) => ({
    label: a.name,
    own: a.type === "own",
    fils: total(a.sums) + (a.key === "other_owes" ? -shared : a.key === "owe_other" ? shared : 0),
  }));
  const kept = { label: KEPT, own: true, fils: total(sums.filter(earlier)) };
  balances.splice(balances.findLastIndex((b) => b.own) + 1, 0, kept); // after the opening balances
  const open = balances.filter((b) => b.fils !== 0);
  return {
    columns: ["Debit", "Credit"],
    rows: [
      ...open.map((b) => ({ label: b.label, fils: b.fils > 0 ? [b.fils, null] : [null, -b.fils] })),
      {
        label: "Total",
        fils: [total(open.filter((b) => b.fils > 0)), minus(total(open.filter((b) => b.fils < 0)))],
        total: true,
      },
    ],
  };
}

/** What the school has, what it owes and its own money on the day; several institutions side by side and together. */
export function balanceSheet(sums: Sum[], on: string, institutions: ReportOf[]): Report {
  const several = institutions.length > 1;
  const earlier = isEarlier(on, institutions);
  const shared = several ? between(sums) : 0;
  const row = (label: string, of: Sum[], sign: 1 | -1, owedBetween: number | null, strong?: true): ReportRow => {
    const each = institutions.map((i) => sign * total(of.filter((s) => s.institutionId === i.id)) + 0);
    return {
      label,
      fils: several ? [...each, owedBetween, each.reduce((t, f) => t + f, 0) + (owedBetween ?? 0)] : each,
      ...(strong && { total: true }),
    };
  };
  const has = ofType(sums, "cash", "bank", "petty_cash", "waiting", "owed_to");
  const kept = sums.filter(earlier);
  return {
    columns: several ? [...institutions.map((i) => i.name), "Owed to each other", "Together"] : ["Amount"],
    rows: [
      row("Money: cash and bank", ofType(sums, "cash", "bank", "petty_cash"), 1, null),
      row("Money on its way", ofType(sums, "waiting"), 1, null),
      row("Owed to the school, with VAT to reclaim", ofType(sums, "owed_to"), 1, minus(shared)),
      row("What the school has", has, 1, minus(shared), true),
      row("Owed by the school, with VAT and To check", ofType(sums, "owed_by", "to_check"), -1, minus(shared)),
      row("Opening balances", ofType(sums, "own"), -1, null),
      ...(total(kept) || kept.length ? [row(KEPT, kept, -1, null)] : []),
      row("Profit this year", ofType(sums, "income", "expense").filter((s) => !earlier(s)), -1, null), // prettier-ignore
      row(
        "What it owes and its own money",
        sums.filter((s) => !has.includes(s)),
        -1,
        minus(shared),
        true,
      ),
    ],
  };
}

/** A closed month of an institution, with the entry that settled its VAT and its day, or nothing yet. */
export type VatState = {
  institutionId: string;
  month: string;
  kind: "vat_paid" | "vat_refunded" | null;
  on: string | null;
};
/** What became of a month's VAT; of several institutions together, each one's by its name unless they are alike. */
function settledIn(month: string, states: VatState[], institutions: ReportOf[]) {
  const each = institutions
    .filter((i) => !i.goLive || i.goLive.slice(0, 7) <= month)
    .map(({ id, name }) => {
      const s = states.find((s) => s.institutionId === id && s.month === month);
      const text = !s ? "month open" : s.kind ? `${FORMS[s.kind].entry} ${formatDate(s.on!)}` : "not yet";
      return { name, text };
    });
  return new Set(each.map((e) => e.text)).size === 1
    ? each[0]!.text
    : each.map((e) => `${e.name}: ${e.text}`).join(", ");
}

/**
 * VAT owed against VAT to reclaim by month, for whoever files the return, and which months are settled; the sums leave
 * out what was paid of it.
 */
export function vatSummary(
  sums: Sum[],
  from: string,
  to: string,
  states: VatState[],
  institutions: ReportOf[],
): Report {
  const months = monthColumns(from, to);
  const read = (of: Sum[], sign: 1 | -1) => months.map((m) => sign * total(of.filter((s) => s.month === m.month)) + 0);
  return {
    columns: months.map((m) => m.label),
    rows: [
      { label: "VAT owed, on fees and other income, less refunds", fils: read(sums.filter((s) => s.key === "vat_owed"), -1) }, // prettier-ignore
      {
        label: "VAT to reclaim, on bills",
        fils: read(
          sums.filter((s) => s.key === "vat_reclaim"),
          1,
        ),
      },
      { label: "Difference", fils: read(sums, -1), total: true },
      { label: "Settled", fils: [], text: months.map((m) => settledIn(m.month, states, institutions)) },
    ],
  };
}

/** A profit and loss of one time as its two sides and what is left: the last figure of each row, which is the whole of it. */
export function sidesOf(result: Report): { income: ReportRow[]; expenses: ReportRow[]; net: number } {
  const rows = result.rows.map((r) => ({ ...r, fils: r.fils.slice(-1) }));
  const at = rows.findIndex((r) => r.total) + 1;
  const rest = rows.slice(at).filter((r) => !r.small);
  return { income: rows.slice(0, at), expenses: rest.slice(0, -1), net: rest.at(-1)!.fils[0]! };
}
