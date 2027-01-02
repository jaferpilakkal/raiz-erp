import { z } from "zod";
import { FORM_KINDS, FORMS, TO_CHECK, type Ask } from "@/lib/books/forms";
import { yearStart } from "@/lib/books/dates";
import { filsFrom } from "@/lib/books/money";
import { OPENING_KINDS, type OpeningKind } from "@/lib/books/opening";
import { AGES, type Age } from "@/lib/books/owed";
import { BYS, type By } from "@/lib/books/period";
import { BASES, REPORTS, TICKS, type Basis, type ReportName, type Tick } from "@/lib/books/reports";
import { billTotals } from "@/lib/books/rules";
import { SHOWS, type Show } from "@/lib/books/sheet";
import { WAITING_KEYS } from "@/lib/books/waiting";
import { partTokens } from "@/lib/validators/documents";

// The Accounts portal's forms (plan M17). Amounts arrive as typed ("1,000.00") and leave as integer fils.

const id = z.uuid();
const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;
const text = (max: number, message: string) =>
  z.string().trim().min(1, message).max(max, `Keep it under ${max} characters`);
const optional = (max: number) =>
  z
    .string()
    .trim()
    .max(max, `Keep it under ${max} characters`)
    .default("")
    .transform((s) => s || undefined);
const amount = (mayBeNone: boolean) =>
  z
    .string()
    .trim()
    .default("")
    .transform((s, ctx) => {
      const n = s ? filsFrom(s) : 0;
      if (n || (mayBeNone && n === 0)) return n;
      ctx.addIssue({ code: "custom", message: "Enter each amount in dirhams, like 1,000.00" });
      return z.NEVER;
    });

const maybeDate = z
  .union([z.literal(""), z.iso.date()])
  .default("")
  .transform((s) => s || undefined);

const chosen = z
  .union([z.literal(""), id])
  .default("")
  .transform((s) => s || undefined);

export const openingInput = z.object({
  institutionId: id,
  goLive: z.iso.date("Choose the day Accounts starts on"),
  /** The month the financial year starts in, on the 1st. */
  yearMonth: z.coerce.number().int().min(1).max(12).default(4),
  /** The opening entry the form was filled from; empty before the first save. */
  replaces: z
    .union([z.literal(""), id])
    .default("")
    .transform((s) => s || null),
  /** By account: cash, the banks and petty-cash boxes, VAT to reclaim and VAT owed. */
  balance: z.record(id, amount(true)).default({}),
  row: z
    .record(
      z.string(),
      z
        .object({
          kind: z.enum(Object.keys(OPENING_KINDS) as [OpeningKind, ...OpeningKind[]]),
          who: optional(120),
          person: chosen,
          what: optional(160),
          amount: amount(false),
          dueOn: maybeDate,
        })
        .superRefine((r, ctx) => {
          const { who } = OPENING_KINDS[r.kind];
          if (who && !(who === "person" ? r.person : r.who))
            ctx.addIssue({
              code: "custom",
              path: [who === "person" ? "person" : "who"],
              message: "Say who each bill, debt and deposit is with",
            });
        }),
    )
    .default({})
    .transform((rows) => Object.values(rows)),
});
export type OpeningInput = z.output<typeof openingInput>;

const name = text(80, "Enter each name");
/** Rows of one list behind the switch: names by id, and the ids whose box is ticked. */
export const list = {
  institutionId: id,
  name: z.record(id, name).default({}),
  active: z.record(id, z.literal("on")).default({}),
  /** `seenOf` the rows the form was opened with. */
  seen: z.string().max(64).default(""),
};

export const moneyAccountsInput = z
  .object({
    ...list,
    /** Who is picked to hold each box; nobody picked leaves the name it has. */
    holder: z.record(id, chosen).default({}),
    newBank: optional(80),
    newBox: optional(80),
    newBoxHolder: chosen,
  })
  .superRefine((d, ctx) => {
    if (d.newBox && !d.newBoxHolder)
      ctx.addIssue({ code: "custom", path: ["newBoxHolder"], message: "Choose who holds the petty cash box" });
    if (d.newBoxHolder && !d.newBox)
      ctx.addIssue({ code: "custom", path: ["newBox"], message: "Give the petty cash box a name" });
  });
export type MoneyAccountsInput = z.output<typeof moneyAccountsInput>;

/** "Update" in Account balances: what is set aside of the cash in hand or a bank account; 0 releases it. */
export const setAsideInput = z.object({
  institutionId: id,
  account: id,
  amount: amount(true),
  fromDay: z.iso.date("Choose the date"),
  note: text(300, "Write a note"),
});
export type SetAsideInput = z.output<typeof setAsideInput>;

export const namesInput = z.object({ ...list, newName: optional(80) });
export type NamesInput = z.output<typeof namesInput>;

/** One of the Add forms (A2). What its form does not ask is dropped, so a crafted field never reaches the books. */
export const entryInput = z
  .object({
    institutionId: id,
    form: z.enum(FORM_KINDS),
    date: maybeDate,
    invoiceDate: maybeDate,
    dueOn: maybeDate,
    reference: optional(60),
    category: chosen,
    person: chosen,
    party: chosen,
    money: chosen,
    to: z.union([z.literal(TO_CHECK), chosen]),
    what: optional(160),
    who: optional(120),
    purchasedFrom: optional(120),
    note: optional(300),
    amount: amount(true),
    beforeVat: amount(true),
    vat: amount(true),
    total: amount(true),
    deduction: amount(true),
    deductionReason: optional(160),
    extra: amount(true),
    extraReason: optional(160),
    item: z.record(id, z.literal("on")).default({}),
    month: z.record(z.string().regex(MONTH), z.literal("on")).default({}),
    doc: z.object({ bill: partTokens }).default({ bill: [] }),
  })
  .transform((d, ctx) => {
    const { fields } = FORMS[d.form];
    const refuse = (path: string, message: string) => ctx.addIssue({ code: "custom", path: [path], message });
    const asks = (a: Ask) => fields.some((f) => f.ask === a);
    const months = Object.keys(d.month);
    d.invoiceDate ??= d.date; // the payment date, until another is given
    const typed = (a: Ask) =>
      a === "figures" ? d.beforeVat : a === "months" ? months.length : a in d ? d[a as keyof typeof d] : true;
    for (const f of fields) if (!f.optional && !typed(f.ask)) refuse(f.ask, `Fill in: ${f.label}.`);

    const [deduction, extra] = asks("extras") ? [d.deduction, d.extra] : [0, 0];
    const bill = asks("figures") ? { beforeVat: d.beforeVat, vat: d.vat, deduction, extra } : undefined;
    if (asks("extras")) {
      if (!!deduction !== !!d.deductionReason)
        refuse("deductionReason", "Give the deduction its amount and its reason.");
      if (!!extra !== !!d.extraReason) refuse("extraReason", "Give the extra charges their amount and their reason.");
    }
    // both amounts are on the form, whichever was typed: they have to say the same
    if (bill?.beforeVat && d.total && d.total !== d.beforeVat + d.vat)
      refuse("total", "The amount before VAT and the VAT do not come to the total.");
    if (bill?.beforeVat && billTotals(bill).cost <= 0) refuse("deduction", "The deduction takes the whole bill away.");
    const kept = <K extends Ask & keyof typeof d>(a: K) => (asks(a) ? d[a] : undefined);
    return {
      institutionId: d.institutionId,
      kind: d.form,
      /** The payment date; of a form that moves no money, the invoice date. */
      date: (asks("date") ? d.date : d.invoiceDate)!,
      invoiceDate: kept("invoiceDate"),
      dueOn: kept("dueOn"),
      reference: kept("reference"),
      category: kept("category"),
      person: kept("person"),
      party: kept("party"),
      money: kept("money"),
      to: kept("to"),
      what: kept("what"),
      who: kept("who"),
      purchasedFrom: kept("purchasedFrom"),
      note: kept("note"),
      fils: asks("amount") ? d.amount : undefined,
      bill,
      deductionReason: deduction ? d.deductionReason : undefined,
      extraReason: extra ? d.extraReason : undefined,
      items: Object.keys(d.item),
      months: asks("months") ? months : [],
      photo: asks("photo") ? d.doc.bill : [],
    };
  });
export type EntryInput = z.output<typeof entryInput>;

/** An adjustment entry (§2.10): two or more accounts or open items, an amount on one side of each, the sides equal. */
export const adjustmentInput = z.object({
  institutionId: id,
  date: z.iso.date("Choose the date"),
  note: text(300, "Say in the note why this is needed."),
  row: z
    .record(
      z.string(),
      z
        .object({ place: z.uuid("Choose the account of each row."), to: amount(true), from: amount(true) })
        .refine((r) => !r.to !== !r.from, "Give each row an amount on one side."),
    )
    .default({})
    .transform((rows) => Object.values(rows).map((r) => ({ place: r.place, fils: r.to - r.from })))
    .refine((rows) => rows.length > 1, "Choose two or more accounts.")
    .refine((rows) => rows.reduce((sum, r) => sum + r.fils, 0) === 0, "Debit and credit must be equal."),
});
export type AdjustmentInput = z.output<typeof adjustmentInput>;

export const reverseInput = z.object({
  institutionId: id,
  entryId: id,
  reason: text(300, "Say why it is reversed."),
});
export type ReverseInput = z.output<typeof reverseInput>;

/** Look, on the dashboard: an entry the other institution made here, and the month it is listed in. */
export const lookInput = z.object({
  institutionId: id,
  entryId: id,
  month: z.string().regex(MONTH),
});
export type LookInput = z.output<typeof lookInput>;

const counted = (none: string | undefined) =>
  z
    .string()
    .trim()
    .transform((s, ctx) => {
      if (!s && !none) return undefined;
      const n = filsFrom(s);
      if (n !== null) return n;
      ctx.addIssue({ code: "custom", message: s || !none ? "Type what was counted in dirhams, like 1,000.00." : none });
      return z.NEVER;
    });
/** Day close (A4): each box counted against what the page showed, what each collector handed over, and the ticks. */
export const closeDayInput = z.object({
  institutionId: id,
  day: z.iso.date("Choose the day"),
  box: z
    .record(
      id,
      z.object({
        shown: z.coerce.number().int(),
        counted: counted("Count the cash first.").transform((n) => n!),
        reason: optional(300),
      }),
    )
    .default({}),
  handed: z.record(id, z.partialRecord(z.enum(["cash", "pos"]), counted(undefined))).default({}),
  tick: z.record(id, z.literal("on")).default({}),
});
export type CloseDayInput = z.output<typeof closeDayInput>;

/** The account a payment or refund in To check belongs to. */
export const accountChoiceInput = z.object({
  institutionId: id,
  item: id,
  account: z.uuid("Choose the account."),
});
export type AccountChoiceInput = z.output<typeof accountChoiceInput>;

export const flagInput = z.object({
  institutionId: id,
  entryId: id,
  note: text(300, "Say what is not right."),
});
export type FlagInput = z.output<typeof flagInput>;

export const settleFlagInput = z.object({
  institutionId: id,
  flagId: id,
  note: text(300, "Say how it was settled."),
});
export type SettleFlagInput = z.output<typeof settleFlagInput>;

/** A settlement, or a cheque that cleared (A5): the payments it covers, or a note when none matches. */
export const settleInput = z
  .object({
    institutionId: id,
    kind: z.enum(WAITING_KEYS),
    date: z.iso.date("Choose the date"),
    into: z.uuid("Choose the bank account."),
    arrived: amount(true),
    item: z.record(id, z.literal("on")).default({}),
    note: optional(300),
  })
  .transform(({ item, ...d }) => ({ ...d, items: Object.keys(item) }));
export type SettleInput = z.output<typeof settleInput>;

export const itemNoteInput = z.object({
  institutionId: id,
  item: id,
  note: text(300, "Write the note."),
});
export type ItemNoteInput = z.output<typeof itemNoteInput>;

const month = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, "Choose the month");
/** Bank match and month close (A8): an account and its month, then what is done there. */
const match = { institutionId: id, account: id, month };
export const tickInput = z.object({ ...match, line: id, on: z.enum(["yes", "no"]).transform((s) => s === "yes") });
export type TickInput = z.output<typeof tickInput>;
export const finishMatchInput = z.object({
  ...match,
  statement: z
    .string()
    .trim()
    .min(1, "Enter the statement's closing balance.")
    // an account may be overdrawn
    .transform((s, ctx) => {
      const n = filsFrom(s.replace(/^[-−]/, ""));
      if (n !== null) return /^[-−]/.test(s) ? 0 - n : n;
      ctx.addIssue({ code: "custom", message: "Enter the statement's closing balance in dirhams, like 220,235.50" });
      return z.NEVER;
    }),
});
export type FinishMatchInput = z.output<typeof finishMatchInput>;
export const bankLineInput = z.object({
  ...match,
  kind: z.enum(["bank_charge", "bank_interest"], "Choose what it is."),
  date: z.iso.date("Choose the date"),
  amount: amount(false),
});
export type BankLineInput = z.output<typeof bankLineInput>;
export const closeMonthInput = z.object({ institutionId: id, month });
export type CloseMonthInput = z.output<typeof closeMonthInput>;

// a blank or unknown value (an "All" picker sends "") is dropped, never an error: the page and its export read alike
const picked = <T extends z.ZodType>(t: T) => t.optional().catch(undefined);
const tick = picked(z.enum(Object.keys(TICKS) as [Tick, ...Tick[]]));
/** What the choice of VAT, included or excluded, sends for the second. */
export const WITHOUT = "without";
const basis = picked(z.enum(Object.keys(BASES) as [Basis, ...Basis[]]));
const entryQuery = z.object({
  month: picked(z.union([z.literal("all"), month])),
  category: picked(id),
  account: picked(id),
  who: picked(z.string().trim().min(1).max(120)),
  tick,
});
export type EntryFilters = { month: string | null; category?: string; account?: string; who?: string; tick?: Tick };

/** The query string of a sheet on the dashboard: which time, and which of a day's transactions; `periodOf` checks `on`. */
export const parseSheetQuery = (
  sp: Record<string, string | string[] | undefined>,
): { by: By; on?: string; show?: Show; update?: string } => ({
  // prettier-ignore
  by: picked(z.enum(Object.keys(BYS) as [By, ...By[]])).parse(sp.by) ?? "day",
  on: picked(z.string().max(10)).parse(sp.on),
  show: picked(z.enum(Object.keys(SHOWS) as [Show, ...Show[]])).parse(sp.show),
  update: picked(id).parse(sp.update), // the account whose set-aside amount is being changed
});

/** The query string of the bank match (A8): a bank account and a month. */
export const parseMatchQuery = (sp: Record<string, string | string[] | undefined>) => ({
  account: picked(id).parse(sp.account),
  month: picked(month).parse(sp.month),
});

/**
 * The query string of a report (A9) about the books of `of`: this year so far unless other days are asked for, never
 * before the first of them started or after today. Where their years differ, it begins with the earlier one.
 */
export function parseReportQuery(
  sp: Record<string, string | string[] | undefined>,
  today: string,
  of: { goLive: string; yearMonth: number }[],
) {
  const goLive = of.map((i) => i.goLive).sort()[0];
  const day = (k: string, other: string) => {
    const d = picked(z.iso.date()).parse(sp[k]) ?? other;
    return d > today ? today : d < goLive ? goLive : d;
  };
  const to = day("to", today);
  const from = day("from", of.map((i) => yearStart(to, i.yearMonth)).sort()[0]);
  const report = picked(z.enum(Object.keys(REPORTS) as [ReportName, ...ReportName[]])).parse(sp.report);
  return {
    report: report ?? "profit-and-loss",
    from: from > to ? to : from,
    to,
    on: day("on", today),
    basis: basis.parse(sp.basis) ?? "payment",
    withoutVat: sp.vat === WITHOUT,
    tick: tick.parse(sp.tick),
  };
}
export type ReportQuery = ReturnType<typeof parseReportQuery>;

/** The query string of a book (A7): whose it is, and its month. */
export const parseBookQuery = (sp: Record<string, string | string[] | undefined>, today: string) => ({
  of: picked(id).parse(sp.of),
  month: parseEntryFilters(sp, today).month,
});
export const parseAge = (value: unknown): Age | undefined =>
  typeof value === "string" && Object.hasOwn(AGES, value) ? (value as Age) : undefined;

/** The query string of Entries (A3) and of its export: this month unless another, or `all`, is asked for. */
export function parseEntryFilters(sp: Record<string, string | string[] | undefined>, today: string): EntryFilters {
  const one = (k: string) => (Array.isArray(sp[k]) ? sp[k][0] : sp[k]);
  const { month, ...rest } = entryQuery.parse(
    Object.fromEntries(Object.keys(entryQuery.shape).map((k) => [k, one(k)])),
  );
  return { ...rest, month: month === "all" ? null : (month ?? today.slice(0, 7)) };
}
