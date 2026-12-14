// The forms behind Add (A2): what each asks, in the drawing's order, and the lines it posts. The screen shows the two
// sides of the same lines the server posts, so what is shown is what is saved.
import { expense, income, move, payOff, type AccountKey, type Bill, type Line, type Place } from "./rules";

export type Ask =
  | "date"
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
  | "photo"
  | "note"
  | "money"
  | "to";
type Field = { ask: Ask; label: string; optional?: true };
export type Form = {
  label: string;
  hint: string;
  group: "out" | "in" | "later";
  fields: Field[];
  /** Shown under the fields. */
  note?: string;
  /** The open items it pays off: of which account, what their total is called, whether each is ticked, and the words when there are none. */
  pays?: { key: AccountKey; total: string; ticks?: true; none: string };
};

const ask = (what: Ask, label: string): Field => ({ ask: what, label });
const maybe = (what: Ask, label: string): Field => ({ ask: what, label, optional: true });
const date = ask("date", "Date");
const amount = ask("amount", "Amount");
const paidFrom = ask("money", "Paid from");
const receivedInto = ask("money", "Received into");
const billFigures = [ask("figures", "Amount before VAT"), maybe("extras", "Deduction and extra charges")];

const forms = {
  expense: {
    label: "Expense paid now",
    hint: "Bought and paid",
    group: "out",
    fields: [
      date,
      ask("category", "Category"),
      ask("what", "Particular"),
      maybe("purchasedFrom", "Purchased from"),
      paidFrom,
      ...billFigures,
      maybe("photo", "Bill photo"),
      maybe("note", "Note"),
    ],
  },
  pay_bill: {
    label: "Pay a bill",
    hint: "A bill entered earlier",
    group: "out",
    fields: [ask("party", "Supplier"), amount, paidFrom, date],
    note: "Not an expense now: it already counted on the bill date.",
    pays: { key: "bills", total: "Open bills", ticks: true, none: "No bill is waiting to be paid." },
  },
  transfer: {
    label: "Transfer",
    hint: "Between two accounts of the school",
    group: "out",
    fields: [ask("money", "From"), ask("to", "To"), amount, date, maybe("note", "Note")],
    note: "Also fills a petty-cash box. Choosing the other institution under To settles what the school owes it: the money waits in their To check until their accountant picks the account it reached.",
  },
  to_person: {
    label: "Money to a person",
    hint: "Personal use by a director or staff member",
    group: "out",
    fields: [ask("person", "Person"), amount, paidFrom, date, ask("what", "Reason")],
    note: "Not an expense: they owe it back.",
  },
  repay_person: {
    label: "Repay a person",
    hint: "Give back what they paid for the school",
    group: "out",
    fields: [ask("party", "Person"), amount, paidFrom, date],
    note: "The expense already counted on the day they bought it.",
    pays: { key: "owe_people", total: "The school owes them now", none: "The school owes nobody now." },
  },
  deposit_paid: {
    label: "Deposit paid",
    hint: "A deposit the school gives",
    group: "out",
    fields: [ask("who", "Paid to"), ask("what", "For"), amount, paidFrom, date],
    note: "Not an expense: it comes back.",
  },
  deposit_return: {
    label: "Return a deposit",
    hint: "Give back a deposit the school holds",
    group: "out",
    fields: [ask("party", "Who gave it"), amount, paidFrom, date],
    pays: { key: "deposits_held", total: "The school holds now", none: "The school holds no deposit now." },
  },
  paid_for_other: {
    label: "Paid for the other institution",
    hint: "One pays the other's cost",
    group: "out",
    fields: [
      ask("other", "For"),
      ask("category", "Their category"),
      ask("what", "Particular"),
      maybe("purchasedFrom", "Purchased from"),
      ask("figures", "Amount before VAT"),
      paidFrom,
      date,
    ],
    note: "Raiz writes the other half in their books: the category and the VAT, against what they now owe this school.",
  },
  other_income: {
    label: "Other income received",
    hint: "Not a fee taken in Raiz",
    group: "in",
    fields: [
      date,
      ask("category", "Category"),
      ask("figures", "Amount before VAT"),
      receivedInto,
      maybe("note", "Note"),
    ],
  },
  receive_owed: {
    label: "Receive owed income",
    hint: "A customer pays what they owe",
    group: "in",
    fields: [ask("party", "Customer"), amount, receivedInto, date],
    note: "Not income now: it already counted on its own date.",
    pays: { key: "customers", total: "Open items", ticks: true, none: "No customer owes the school now." },
  },
  from_person: {
    label: "Money back from a person",
    hint: "They return what they owe",
    group: "in",
    fields: [ask("party", "Person"), amount, receivedInto, date],
    note: "Any way of paying back goes here: cash, card or transfer.",
    pays: { key: "people_owe", total: "They owe now", none: "No person owes the school now." },
  },
  deposit_back: {
    label: "Deposit back",
    hint: "A deposit the school gave comes back",
    group: "in",
    fields: [ask("party", "From"), amount, receivedInto, date],
    pays: { key: "deposits_paid", total: "Paid earlier", none: "The school has no deposit out now." },
  },
  deposit_taken: {
    label: "Deposit taken",
    hint: "A deposit given to the school",
    group: "in",
    fields: [ask("who", "From"), ask("what", "For"), amount, receivedInto, date],
    note: "Not income: the school has to give it back. None are taken from parents.",
  },
  bill: {
    label: "Bill to pay later",
    hint: "The bill is here, the payment is not",
    group: "later",
    fields: [
      ask("who", "Supplier"),
      maybe("reference", "Bill number"),
      ask("date", "Bill date"),
      maybe("dueOn", "Due date"),
      ask("category", "Category"),
      ask("what", "Particular"),
      ...billFigures,
      maybe("photo", "Bill photo"),
      maybe("note", "Note"),
    ],
    note: "Counts as an expense on the bill date.",
  },
  income_later: {
    label: "Income to collect later",
    hint: "Earned, not yet paid to the school",
    group: "later",
    fields: [
      ask("who", "Customer"),
      date,
      maybe("dueOn", "Due date"),
      ask("figures", "Amount before VAT"),
      ask("note", "Note"),
    ],
    note: "Not for school fees: those stay in Fee collection.",
  },
  person_paid: {
    label: "A person paid for the school",
    hint: "They used their own money",
    group: "later",
    fields: [
      ask("person", "Person"),
      date,
      ask("category", "Category"),
      ask("what", "Particular"),
      maybe("purchasedFrom", "Purchased from"),
      ...billFigures,
      maybe("photo", "Bill photo"),
      maybe("note", "Note"),
    ],
    note: "Later, Repay a person gives the money back.",
  },
} satisfies Record<string, Form>;
export type FormKind = keyof typeof forms;
export const FORMS: Record<FormKind, Form> = forms;
export const FORM_KINDS = Object.keys(forms) as [FormKind, ...FormKind[]];
export const FORM_GROUPS: [Form["group"], string][] = [
  ["out", "Money out"],
  ["in", "Money in"],
  ["later", "No money moving now"],
];

export type Option = { value: string; label: string };
/** A money account; or, with what is `left` of it, a cash difference or an amount to check standing in for one. */
export type MoneyOption = Option & { left?: number };
export type Person = { value: string; name: string; kind: "director" | "staff" };
export type OpenItem = {
  item: string;
  key: AccountKey;
  partyId: string | null;
  who: string | null;
  what: string;
  dueOn: string | null;
  fils: number;
  /** The money of a payment or refund. */
  receipt?: boolean;
};
/** What the books offer a form now. Open items are the oldest first. */
export type Choices = {
  names: Partial<Record<AccountKey, string>>;
  money: MoneyOption[];
  categories: Option[];
  /** Others, and Fees taken outside Raiz. */
  income: Option[];
  people: Person[];
  /** Names on the list already, offered while a new one is typed. */
  known: string[];
  open: OpenItem[];
  /** The other institution, once it keeps books too. */
  other: { id: string; name: string; categories: Option[] } | null;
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
  fils?: number;
  bill?: Bill;
  money?: string;
  to?: string;
  note?: string;
};

/** Whether a money choice can be the one the money left (`from`) or reached (`into`): a stand-in only until it is used up. */
export const canBe = (side: "from" | "into", { left }: MoneyOption) =>
  left === undefined || (side === "from" ? left > 0 : left < 0);

/** The open items a form pays off: the chosen party's, or the ticked ones; a transfer to the other institution, what is owed to it. */
export function openOf(kind: FormKind, a: Answers, c: Choices): OpenItem[] {
  if (kind === "transfer") return a.to && a.to === c.other?.id ? c.open.filter((o) => o.key === "owe_other") : [];
  const { pays } = FORMS[kind];
  if (!pays || !a.party) return [];
  return c.open.filter(
    (o) => o.key === pays.key && o.partyId === a.party && (!pays.ticks || !!a.items?.includes(o.item)),
  );
}

/** Whom an entry is with, by name. */
export function whoOf(kind: FormKind, a: Answers, c: Choices): string | undefined {
  if (kind === "paid_for_other") return c.other?.name;
  const person = a.person && c.people.find((p) => p.value === a.person)?.name;
  const party = a.party && c.open.find((o) => o.partyId === a.party)?.who;
  return person || party || a.who || undefined;
}

/** What an entry is about: as typed, else what it pays off, else its note or the form's own name. */
export const whatOf = (kind: FormKind, a: Answers, c: Choices): string =>
  a.what || [...new Set(openOf(kind, a, c).map((o) => o.what))].join(", ").slice(0, 160) || a.note || FORMS[kind].label;

/** Whether the note has to say what nothing else on the form does: what to check, what income under Others was for. */
export const needsNote = (kind: FormKind, a: Answers, c: Choices): boolean =>
  (kind === "transfer" && a.to === TO_CHECK) ||
  (kind === "other_income" && c.income.find((o) => o.value === a.category)?.label === c.names.others);

/** What a form's Category offers. */
export const categoriesOf = (kind: FormKind, c: Choices): Option[] =>
  kind === "other_income" ? c.income : kind === "paid_for_other" ? (c.other?.categories ?? []) : c.categories;

/** The lines a form posts; null while something is missing or no longer offered, or when it pays off more than is open. */
export function formLines(kind: FormKind, a: Answers, c: Choices, partyId?: string): Line[] | null {
  const { bill, fils } = a;
  const place = (value: string | undefined, side: "from" | "into"): Place | null => {
    const m = c.money.find((o) => o.value === value && canBe(side, o));
    return m ? (m.left === undefined ? { account: m.value } : { item: m.value }) : null;
  };
  const opens = (key: AccountKey): Place => ({
    opens: { key, what: whatOf(kind, a, c), partyId, dueOn: a.dueOn, reference: a.reference, note: a.note },
  });
  const category = categoriesOf(kind, c).some((o) => o.value === a.category) ? { account: a.category! } : null;
  const money = place(a.money, FORMS[kind].group === "in" ? "into" : "from");
  switch (kind) {
    case "expense":
      return bill && category && money ? expense(bill, category, money) : null;
    case "bill":
      return bill && category ? expense(bill, category, opens("bills")) : null;
    case "person_paid":
      return bill && category ? expense(bill, category, opens("owe_people")) : null;
    case "other_income":
      return bill && category && money ? income(bill.beforeVat, bill.vat, category, money) : null;
    case "income_later":
      return bill ? income(bill.beforeVat, bill.vat, { key: "others" }, opens("customers")) : null;
    case "paid_for_other":
      return bill && category && money ? move(money, opens("other_owes"), bill.beforeVat + bill.vat) : null;
  }
  if (!fils || !money) return null;
  switch (kind) {
    case "to_person":
      return move(money, opens("people_owe"), fils);
    case "deposit_paid":
      return move(money, opens("deposits_paid"), fils);
    case "deposit_taken":
      return move(opens("deposits_held"), money, fils);
    case "transfer": {
      if (a.to === TO_CHECK) return move(money, opens("to_check"), fils);
      if (a.to && a.to === c.other?.id) return payOff(openOf(kind, a, c), fils, money);
      const to = a.to === a.money ? null : place(a.to, "into");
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

/** The two sides of what a form is about to post, by name. */
export function sides(lines: Line[], c: Pick<Choices, "names" | "money" | "open"> & Partial<Choices>, who?: string) {
  const offered = [...c.money, ...(c.categories ?? []), ...(c.income ?? []), ...(c.other?.categories ?? [])];
  const nameOf = (at: Place) => {
    if ("key" in at) return c.names[at.key] ?? at.key;
    if ("opens" in at) return sideName(at.opens.key, c.names[at.opens.key] ?? at.opens.key, who);
    const id = "item" in at ? at.item : at.account;
    const open = c.open.find((o) => o.item === id);
    return open
      ? sideName(open.key, c.names[open.key] ?? open.key, open.who)
      : (offered.find((o) => o.value === id)?.label ?? "");
  };
  return bySide(lines.map(({ at, fils }) => ({ name: nameOf(at), fils })));
}
