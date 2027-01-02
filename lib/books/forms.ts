// The forms behind Add (A2): what each asks, in the drawing's order, and the lines it posts. The screen shows the two
// sides of the same lines the server posts, so what is shown is what is saved.
import { formatMonth } from "@/lib/format";
import {
  expense,
  income,
  move,
  opposite,
  payOff,
  settleVat,
  type AccountKey,
  type Bill,
  type Line,
  type Place,
} from "./rules";

export type Ask =
  | "date"
  | "invoiceDate"
  | "dueOn"
  | "reference"
  | "category"
  | "what"
  | "purchasedFrom"
  | "who"
  | "person"
  | "party"
  | "other"
  | "amount"
  | "figures"
  | "extras"
  | "months"
  | "photo"
  | "note"
  | "money"
  | "to";
type Field = { ask: Ask; label: string; optional?: true };
export type Form = {
  /** What the accountant does, on Add. */
  label: string;
  /** What happened, wherever its entries are listed (remaining-portals §2.5). */
  entry: string;
  group: "income" | "expenses" | "other" | "vat";
  /** Whether money comes in or goes out; not set where none moves now. */
  moves?: "in" | "out";
  fields: Field[];
  /** It settles months of VAT (`Answers.months`): what the difference of their VAT payable and VAT receivable is called. */
  settles?: string;
  /** The open items it pays off: of which account, what their total is called, whether each is ticked. */
  pays?: { key: AccountKey; total: string; ticks?: true };
};

const ask = (what: Ask, label: string): Field => ({ ask: what, label });
const maybe = (what: Ask, label: string): Field => ({ ask: what, label, optional: true });
const date = ask("date", "Payment date");
/** Left empty, it is the payment date. */
const billDate = maybe("invoiceDate", "Bill date");
const amount = ask("amount", "Amount");
const paidFrom = ask("money", "Paid from");
const receivedInto = ask("money", "Received into");
const figures = ask("figures", "Amount");
const extras = maybe("extras", "Deductions and charges");
const note = maybe("note", "Note");

const forms = {
  other_income: {
    label: "Receive income",
    entry: "Income received",
    group: "income",
    moves: "in",
    fields: [date, maybe("invoiceDate", "Invoice date"), ask("category", "Category"), figures, receivedInto, note],
  },
  income_later: {
    label: "Record income to collect later",
    entry: "Income to collect",
    group: "income",
    fields: [
      ask("who", "Customer"),
      ask("category", "Category"),
      ask("invoiceDate", "Invoice date"),
      maybe("dueOn", "Due date"),
      figures,
      note,
    ],
  },
  receive_owed: {
    label: "Receive income owed",
    entry: "Owed income received",
    group: "income",
    moves: "in",
    fields: [ask("party", "Customer"), amount, receivedInto, date],
    pays: { key: "customers", total: "Open items", ticks: true },
  },
  expense: {
    label: "Record an expense",
    entry: "Expense",
    group: "expenses",
    moves: "out",
    fields: [
      date,
      billDate,
      ask("category", "Category"),
      ask("what", "Particulars"),
      maybe("purchasedFrom", "Supplier"),
      paidFrom,
      figures,
      maybe("photo", "Attachment"),
      extras,
      note,
    ],
  },
  bill: {
    label: "Record a bill to pay later",
    entry: "Bill",
    group: "expenses",
    fields: [
      ask("who", "Supplier"),
      maybe("reference", "Bill number"),
      ask("invoiceDate", "Bill date"),
      maybe("dueOn", "Due date"),
      ask("category", "Category"),
      ask("what", "Particulars"),
      figures,
      maybe("photo", "Attachment"),
      extras,
      note,
    ],
  },
  pay_bill: {
    label: "Pay a bill",
    entry: "Bill payment",
    group: "expenses",
    moves: "out",
    fields: [ask("party", "Supplier"), amount, paidFrom, date],
    pays: { key: "bills", total: "Open bills", ticks: true },
  },
  repay_person: {
    label: "Repay a person",
    entry: "Person repaid",
    group: "expenses",
    moves: "out",
    fields: [ask("party", "Person"), amount, paidFrom, date],
    pays: { key: "owe_people", total: "Balance" },
  },
  from_supplier: {
    label: "Get money back from a supplier",
    entry: "Money back from supplier",
    group: "expenses",
    moves: "in",
    fields: [
      ask("who", "Supplier"),
      ask("category", "Category"),
      figures,
      receivedInto,
      date,
      maybe("invoiceDate", "Credit note date"),
      maybe("photo", "Attachment"),
      note,
    ],
  },
  transfer: {
    label: "Transfer between accounts",
    entry: "Transfer",
    group: "other",
    moves: "out",
    fields: [ask("money", "From"), ask("to", "To"), amount, date, note],
  },
  to_person: {
    label: "Give money to a person",
    entry: "Money given to a person",
    group: "other",
    moves: "out",
    fields: [ask("person", "Person"), amount, paidFrom, date, ask("what", "Reason")],
  },
  from_person: {
    label: "Get money back from a person",
    entry: "Money back from a person",
    group: "other",
    moves: "in",
    fields: [ask("party", "Person"), amount, receivedInto, date],
    pays: { key: "people_owe", total: "Balance" },
  },
  deposit_paid: {
    label: "Pay a deposit",
    entry: "Deposit paid",
    group: "other",
    moves: "out",
    fields: [ask("who", "Paid to"), ask("what", "For"), amount, paidFrom, date],
  },
  deposit_back: {
    label: "Get a deposit back",
    entry: "Deposit back",
    group: "other",
    moves: "in",
    fields: [ask("party", "From"), amount, receivedInto, date],
    pays: { key: "deposits_paid", total: "Balance" },
  },
  deposit_taken: {
    label: "Take a deposit",
    entry: "Deposit taken",
    group: "other",
    moves: "in",
    fields: [ask("who", "From"), ask("what", "For"), amount, receivedInto, date],
  },
  deposit_return: {
    label: "Return a deposit",
    entry: "Deposit returned",
    group: "other",
    moves: "out",
    fields: [ask("party", "From"), amount, paidFrom, date],
    pays: { key: "deposits_held", total: "Balance" },
  },
  paid_for_other: {
    label: "Pay for the other institution",
    entry: "Paid for the other institution",
    group: "other",
    moves: "out",
    fields: [
      ask("other", "For"),
      ask("category", "Their category"),
      ask("what", "Particulars"),
      maybe("purchasedFrom", "Supplier"),
      figures,
      paidFrom,
      date,
      billDate,
    ],
  },
  vat_paid: {
    label: "Pay VAT to the government",
    entry: "VAT paid",
    group: "vat",
    moves: "out",
    fields: [ask("months", "Months"), ask("amount", "Amount paid"), paidFrom, date, maybe("photo", "Attachment"), note],
    settles: "Net VAT payable",
  },
  vat_refunded: {
    label: "Receive a VAT refund",
    entry: "VAT refund received",
    group: "vat",
    moves: "in",
    fields: [
      ask("months", "Months"),
      ask("amount", "Amount received"),
      receivedInto,
      date,
      maybe("photo", "Attachment"),
      note,
    ],
    settles: "Net VAT receivable",
  },
} satisfies Record<string, Form>;
export type FormKind = keyof typeof forms;
export const FORMS: Record<FormKind, Form> = forms;
export const FORM_KINDS = Object.keys(forms) as [FormKind, ...FormKind[]];
/** The menu's groups. Accounting adjustments, the super admin's, comes after them. */
export const FORM_GROUPS: [Form["group"], string][] = [
  ["income", "Income"],
  ["expenses", "Expenses"],
  ["other", "Other transactions"],
  ["vat", "VAT"],
];

/** What a form does to the money, for the mark beside it on Add: moving it to or from a person is a transfer. */
export type FormMark = "in" | "out" | "between" | "later";
export const markOf = (kind: FormKind): FormMark =>
  kind === "transfer" || kind === "to_person" || kind === "from_person" ? "between" : (FORMS[kind].moves ?? "later");

export type Option = { value: string; label: string };
/** A money account; or, with what is `left` of it, a cash difference, an amount to check or a bill standing in for one. */
export type MoneyOption = Option & { left?: number };
/** Somebody picked, never typed: `label` tells two of one name apart. */
export type Person = Option & { name: string; kind: "director" | "staff" };
export type OpenItem = {
  item: string;
  key: AccountKey;
  partyId: string | null;
  who: string | null;
  /** Whose it is, by the value they are picked by (`Person`). */
  person?: string | null;
  /** The school's money in their hands: from Give money to a person, not an advance or a debt from the opening list. */
  given?: boolean;
  what: string;
  dueOn: string | null;
  fils: number;
  /** The money of a payment or refund. */
  receipt?: boolean;
  /** Salaries to pay typed at Setup that HR has no month for: with nobody by name, Pay a bill pays it as it is. */
  alone?: true;
};
/** What a form that pays off open items (`pays`) picks them by: whose they are, or the one that is nobody's. */
export const payeeOf = (o: OpenItem): string | null => (o.alone ? o.item : o.partyId);
/** The items such a form offers. */
export const payable = (kind: FormKind, c: Choices): OpenItem[] =>
  c.open.filter((o) => o.key === FORMS[kind].pays?.key || (kind === "pay_bill" && o.alone));
/** What a closed month put in VAT owed and VAT to reclaim: VAT collected and VAT paid on bills, both above zero. */
export type VatMonth = { month: string; owed: number; reclaim: number };
/** What the books offer a form now. Open items are the oldest first. */
export type Choices = {
  names: Partial<Record<AccountKey, string>>;
  money: MoneyOption[];
  categories: Option[];
  income: Option[];
  people: Person[];
  /** Names of outsiders the books know already, offered while a new one is typed. */
  known: string[];
  open: OpenItem[];
  /** The other institution, once it keeps books too. */
  other: { id: string; name: string; categories: Option[] } | null;
  /** The closed months whose VAT is not settled yet, and the first month still open. */
  vat: { months: VatMonth[]; open: string };
};
/** Under To: the money waits in To check until it is known where it went. */
export const TO_CHECK = "to_check";

/** A form's answers: the values chosen from `Choices`, and what was typed. */
export type Answers = {
  category?: string;
  what?: string;
  dueOn?: string;
  reference?: string;
  who?: string;
  person?: string;
  party?: string;
  items?: string[];
  months?: string[];
  fils?: number;
  bill?: Bill;
  money?: string;
  to?: string;
  note?: string;
};

/** Whether a money choice can be the one the money left (`from`) or reached (`into`): a stand-in only until it is used up. */
export const canBe = (side: "from" | "into", { left }: MoneyOption) =>
  left === undefined || (side === "from" ? left > 0 : left < 0);

/** What a form offers where the money left or arrived: the accounts, and off an open bill what that supplier gives back. */
export function moneyOf(kind: FormKind, a: Answers, c: Choices): MoneyOption[] {
  const side = FORMS[kind].moves === "in" ? "into" : "from";
  const who = kind === "from_supplier" && a.who?.trim().toLowerCase();
  const bills = c.open.filter((o) => o.key === "bills" && who && o.who?.toLowerCase() === who);
  return [
    ...c.money.filter((o) => canBe(side, o)),
    ...bills.map((o) => ({ value: o.item, label: `Off an open bill: ${o.what}`, left: o.fils })),
  ];
}

/** The person an answer picked: who the money is given to, or who paid an expense with their own. */
export const personOf = (kind: FormKind, a: Answers, c: Choices): Person | undefined =>
  c.people.find((p) => p.value === (kind === "expense" ? a.money : a.person)) ??
  // a deposit can also come from somebody on the list, typed by the label that picks them
  (kind === "deposit_taken" ? c.people.find((p) => p.label === a.who) : undefined);

/** The names offered while `who` is typed. */
export const namesOf = (kind: FormKind, c: Choices): string[] =>
  kind === "deposit_taken" ? [...c.known, ...c.people.map((p) => p.label)] : c.known;

/** The open items a form pays off: the chosen party's, or the ticked ones; what the payer of an expense holds; a transfer to the other institution, what is owed to it. */
export function openOf(kind: FormKind, a: Answers, c: Choices): OpenItem[] {
  if (kind === "transfer") return a.to && a.to === c.other?.id ? c.open.filter((o) => o.key === "owe_other") : [];
  if (kind === "expense") return c.open.filter((o) => o.given && o.person === a.money);
  if (kind === "from_supplier") return c.open.filter((o) => o.key === "bills" && o.item === a.money);
  const { pays } = FORMS[kind];
  if (!pays || !a.party) return [];
  return payable(kind, c).filter((o) => payeeOf(o) === a.party && (!pays.ticks || !!a.items?.includes(o.item)));
}

/** Whom an entry is with, by name. */
export function whoOf(kind: FormKind, a: Answers, c: Choices): string | undefined {
  if (kind === "paid_for_other") return c.other?.name;
  const party = a.party && c.open.find((o) => o.partyId === a.party)?.who;
  return personOf(kind, a, c)?.name || party || a.who || undefined;
}

/** The months a settlement takes: the ticked ones that are still offered, the oldest first. */
export const monthsOf = (a: Answers, c: Choices): VatMonth[] => c.vat.months.filter((m) => a.months?.includes(m.month));

/** What an entry is about: as typed, else what it pays off or settles, else its note or the name of what happened. */
export const whatOf = (kind: FormKind, a: Answers, c: Choices): string => {
  const of = FORMS[kind].settles
    ? monthsOf(a, c).map((m) => formatMonth(m.month))
    : [...new Set(openOf(kind, a, c).map((o) => o.what))];
  return a.what || of.join(", ").slice(0, 160) || a.note || FORMS[kind].entry;
};

/** Whether the note has to say what nothing else on the form does: what to check, what income under Others was for. */
export const needsNote = (kind: FormKind, a: Answers, c: Choices): boolean =>
  (kind === "transfer" && a.to === TO_CHECK) ||
  ((kind === "other_income" || kind === "income_later") &&
    c.income.find((o) => o.value === a.category)?.label === c.names.others);

/** Accounts to choose from. An income and an expense category may share a name (§2.5), and then say which they are. */
export const accountOptions = (of: { id: string; name: string; type: string }[]): Option[] =>
  of.map((a) => {
    const twin = of.some((b) => b.id !== a.id && b.name.toLowerCase() === a.name.toLowerCase());
    return { value: a.id, label: twin ? `${a.name} (${a.type})` : a.name };
  });

/**
 * The day an entry is posted on: its payment date. What moves no money now has only its own date; where that is in a
 * closed month or before the books started, the first open day stands for it.
 */
export function entryDay(a: { kind: FormKind; date: string }, openMonth: string, goLive: string): string {
  if (FORMS[a.kind].moves) return a.date;
  return [a.date, `${openMonth}-01`, goLive].sort().at(-1)!;
}

/** What a form's Category offers. */
export const categoriesOf = (kind: FormKind, c: Choices): Option[] =>
  FORMS[kind].group === "income" ? c.income : kind === "paid_for_other" ? (c.other?.categories ?? []) : c.categories;

/** The lines a form posts; null while something is missing or no longer offered, or when it pays off more than is open. */
export function formLines(kind: FormKind, a: Answers, c: Choices, partyId?: string): Line[] | null {
  const { bill, fils } = a;
  const place = (m: MoneyOption | undefined): Place | null =>
    m ? (m.left === undefined ? { account: m.value } : { item: m.value }) : null;
  const opens = (key: AccountKey): Place => ({
    opens: { key, what: whatOf(kind, a, c), partyId, dueOn: a.dueOn, reference: a.reference, note: a.note },
  });
  const category = categoriesOf(kind, c).some((o) => o.value === a.category) ? { account: a.category! } : null;
  const money = place(moneyOf(kind, a, c).find((o) => o.value === a.money));
  switch (kind) {
    case "expense": {
      const from = personOf(kind, a, c) ? opens("owe_people") : money;
      return bill && category && from ? expense(bill, category, from, openOf(kind, a, c)) : null;
    }
    case "bill":
      return bill && category ? expense(bill, category, opens("bills")) : null;
    case "from_supplier": {
      const [off] = openOf(kind, a, c);
      if (!bill || !category || !money || (off && bill.beforeVat + bill.vat > Math.abs(off.fils))) return null;
      return opposite(expense(bill, category, money));
    }
    case "other_income":
      return bill && category && money ? income(bill.beforeVat, bill.vat, category, money) : null;
    case "income_later":
      return bill && category ? income(bill.beforeVat, bill.vat, category, opens("customers")) : null;
    case "paid_for_other":
      return bill && category && money ? move(money, opens("other_owes"), bill.beforeVat + bill.vat) : null;
  }
  if (!fils || !money) return null;
  switch (kind) {
    case "vat_paid":
    case "vat_refunded": {
      const months = monthsOf(a, c);
      if (!months.length || months.length < (a.months?.length ?? 0)) return null;
      return settleVat(months, kind === "vat_paid" ? fils : -fils, money);
    }
    case "to_person":
      return move(money, opens("people_owe"), fils);
    case "deposit_paid":
      return move(money, opens("deposits_paid"), fils);
    case "deposit_taken":
      return move(opens("deposits_held"), money, fils);
    case "transfer": {
      if (a.to === TO_CHECK) return move(money, opens("to_check"), fils);
      if (a.to && a.to === c.other?.id) return payOff(openOf(kind, a, c), fils, money);
      const to = place(c.money.find((o) => o.value === a.to && a.to !== a.money && canBe("into", o)));
      return to && move(money, to, fils);
    }
    default:
      return payOff(openOf(kind, a, c), fils, money);
  }
}

/** One side's name as the accountant reads it: "Bills owed: Example Bus Company", "Owed by Khalid Example". */
export function sideName(key: AccountKey | null | undefined, account: string, who?: string | null): string {
  if (!who) return account;
  switch (key) {
    case "customers":
    case "people_owe":
    case "other_owes":
      return `Owed by ${who}`;
    case "owe_people":
    case "owe_other":
      return `Owed to ${who}`;
    default:
      return `${account}: ${who}`;
  }
}

export type Side = { name: string; fils: number };
/** Where the money or value went and where it came from; lines of one name are one row. */
export function bySide(lines: Side[]): { to: Side[]; from: Side[] } {
  const side = (sign: number) => {
    const rows = new Map<string, number>();
    for (const { name, fils } of lines) if (fils * sign > 0) rows.set(name, (rows.get(name) ?? 0) + Math.abs(fils));
    return [...rows].map(([name, fils]) => ({ name, fils }));
  };
  return { to: side(1), from: side(-1) };
}

/** What a place a form posts to is called, `who` being whom the entry is with. */
export const namer =
  (c: Pick<Choices, "names" | "money" | "open"> & Partial<Choices>, who?: string) =>
  (at: Place): string => {
    const offered = [...c.money, ...(c.categories ?? []), ...(c.income ?? []), ...(c.other?.categories ?? [])];
    if ("key" in at) return c.names[at.key] ?? at.key;
    if ("opens" in at) return sideName(at.opens.key, c.names[at.opens.key] ?? at.opens.key, who);
    const id = "item" in at ? at.item : at.account;
    const open = c.open.find((o) => o.item === id);
    return open
      ? sideName(open.key, c.names[open.key] ?? open.key, open.who)
      : (offered.find((o) => o.value === id)?.label ?? "");
  };

const named = (lines: Line[], name: (at: Place) => string): Side[] =>
  lines.map(({ at, fils }) => ({ name: name(at), fils }));

/** The two sides of what a form is about to post, by name. */
export const sides = (lines: Line[], c: Parameters<typeof namer>[0], who?: string) =>
  bySide(named(lines, namer(c, who)));

export type JournalRow = { account: string; debit: number | null; credit: number | null };
/** The two sides as a journal entry reads them: the debits first. */
export const journalRows = ({ to, from }: { to: Side[]; from: Side[] }): JournalRow[] => [
  ...to.map((r) => ({ account: r.name, debit: r.fils, credit: null })),
  ...from.map((r) => ({ account: r.name, debit: null, credit: r.fils })),
];
export const journal = (lines: Line[], name: (at: Place) => string): JournalRow[] =>
  journalRows(bySide(named(lines, name)));
