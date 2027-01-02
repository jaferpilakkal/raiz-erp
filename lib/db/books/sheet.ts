// The sheets (design README §1, §3): a day, month, quarter, term or year read out of the books' lines. Nothing of them
// is stored; the arithmetic is lib/books/sheet.
import { eq, max, sql, type SQL } from "drizzle-orm";
import { entryLabel, type EntryKind } from "@/lib/books/kinds";
import type { Period } from "@/lib/books/period";
import { profitAndLoss, type Report } from "@/lib/books/reports";
import { partsOf, rowsOf, sheetOf, total, transferOf, type Cols, type Moved, type Part, type Sheet, type Transaction } from "@/lib/books/sheet"; // prettier-ignore
import { settlementOf, WAITING_KEYS } from "@/lib/books/waiting";
import type { Db, Tx } from "@/lib/db/client";
import { dayClose } from "@/lib/db/schema";
import type { PaymentMode } from "@/lib/documents/receipt";
import { formatClass, formatDate } from "@/lib/format";
import { counted, inHand, opens } from "./counted";
import { resultSums } from "./reports";
import type { Started } from "./scope";

/** The column of a sheet the line `l` on the account `a` moves; null for one that is not money. */
const COLUMN = sql`case when a.type in ('cash', 'petty_cash') then 'cash' when a.type = 'bank' then 'bank'
  when a.type in ('waiting', 'to_check') then 'pending' when a.key = 'people_owe' and ${inHand(sql`l.item_id`)} then 'cash' end`;
const OPENS = opens(sql`e.kind`, sql`e.reverses_id`);
type Column = "cash" | "bank" | "pending";
const COLUMNS: Column[] = ["cash", "bank", "pending"];
const num = (x: string | null | undefined) => Number(x ?? 0);

/** Income by payment mode, in its order; money that is no fee goes by where it was received. */
const MODES: Record<PaymentMode, string> = { cash: "Cash", pos: "POS", nomod: "Nomod", account_transfer: "Bank transfer", cheque: "Cheque", other: "Other" }; // prettier-ignore
const RECEIVED: Record<Column, PaymentMode> = { cash: "cash", bank: "account_transfer", pending: "other" };

/** What each entry of the days moved, in the order they were recorded; those that neither moved nor counted are left out. */
async function movedIn(q: Db | Tx, of: Started, from: string, to: string) {
  const days = sql`e.institution_id = ${of.id} and e.entry_date between ${from} and ${to} and not ${OPENS}`;
  const rows = await q.execute<
    { id: string; day: string; mode: PaymentMode | null } & Record<
      Column | "into" | "income" | "expenses",
      string | null
    >
  >(sql`
    with ${counted([of], { from, to, basis: "payment" })}
    , held as (
      select l.entry_id, l.account_id, ${COLUMN} as col, sum(l.amount_fils) as fils
      from book_entry e join book_line l on l.entry_id = e.id join book_account a on a.id = l.account_id
      where ${days} group by 1, 2, 3
    ), money as (
      select entry_id, sum(fils) filter (where col = 'cash') as cash, sum(fils) filter (where col = 'bank') as bank,
        sum(fils) filter (where col = 'pending') as pending, sum(greatest(fils, 0)) as "into"
      from held where col is not null group by 1
    ), came as ( -- a VAT refund is income, as includingVat() has it
      select entry_id, -sum(fils + vat) filter (where side = 'income') as income,
        sum(fils + vat) filter (where side = 'expense') as expenses
      from (select *, case settled when 'vat_refunded' then 'income' else type end as side from counted) c group by 1
    )
    select e.id, e.entry_date::text as day, coalesce(p.mode, r.mode)::text as mode, m.cash, m.bank, m.pending, m."into",
      c.income, c.expenses
    from book_entry e left join money m on m.entry_id = e.id left join came c on c.entry_id = e.id
      left join payment p on p.id = e.payment_id left join refund r on r.id = e.refund_id
    where ${days} and (m.entry_id is not null or c.entry_id is not null)
    order by e.entry_date, e.created_at, e.id`);
  return rows.map((r): Moved & { mode: PaymentMode | null } => ({
    id: r.id,
    day: r.day,
    mode: r.mode,
    cols: [num(r.cash), num(r.bank), num(r.pending)],
    into: num(r.into),
    income: num(r.income),
    expenses: num(r.expenses),
  }));
}

/** What the accounts held before the first day and after the last one, read from them alone. */
async function endsOf(q: Db | Tx, institutionId: string, from: string, to: string) {
  const rows = await q.execute<{ col: Column; opening: string | null; closing: string | null }>(sql`
    select col, sum(fils) filter (where opens or day < ${from}) as opening, sum(fils) filter (where opens or day <= ${to}) as closing
    from (select ${COLUMN} as col, ${OPENS} as opens, e.entry_date as day, l.amount_fils as fils
      from book_entry e join book_line l on l.entry_id = e.id join book_account a on a.id = l.account_id
      where e.institution_id = ${institutionId}) x
    where col is not null group by col`);
  const read = (end: "opening" | "closing") => COLUMNS.map((c) => num(rows.find((r) => r.col === c)?.[end])) as Cols;
  return { opening: read("opening"), closing: read("closing") };
}

export type Mode = { mode: string; count: number; fils: number };
/** A receipt and its cancel are none together. */
function modesOf(moved: (Moved & { mode: PaymentMode | null })[]): Mode[] {
  const income = moved
    .filter((m) => m.income)
    .map((m) => {
      const into = COLUMNS.find((_, n) => m.cols[n]! * m.income > 0);
      return { fils: m.income, mode: m.mode ?? (into ? RECEIVED[into] : "other") };
    });
  return (Object.keys(MODES) as PaymentMode[]).map((mode) => {
    const own = income.filter((i) => i.mode === mode);
    return {
      mode: MODES[mode],
      count: Math.max(own.reduce((n, i) => n + Math.sign(i.fils), 0), 0), // prettier-ignore
      fils: own.reduce((sum, i) => sum + i.fils, 0),
    };
  });
}

/**
 * The sheet of a time, with its summary by day (a month) or by month (longer), its income by payment mode, and the
 * profit and loss of anything longer than a day. A day is closed by Day close, a longer time by its last Month close.
 */
export async function sheet(
  q: Db | Tx,
  of: Started,
  { by, from, to, ends }: Period,
): Promise<Sheet & { closed: boolean; parts: (Part & { closed: boolean })[]; modes: Mode[]; result: Report | null }> {
  const [moved, { opening, closing }, [last], sums] = await Promise.all([
    movedIn(q, of, from, to),
    endsOf(q, of.id, from, to),
    q
      .select({
        day: max(dayClose.day),
        month: sql<
          string | null
        >`(select to_char(max(month), 'YYYY-MM') from month_close where institution_id = ${of.id})`,
      })
      .from(dayClose)
      .where(eq(dayClose.institutionId, of.id)),
    by === "day" ? null : resultSums(q, [of], { from, to, basis: "payment" }),
  ]);
  const closed = (key: string) => key <= ((key.length > 7 ? last!.day : last!.month) ?? "");
  const parts = by === "day" ? [] : partsOf(total(opening), moved, by === "month" ? "day" : "month", from, to);
  return {
    ...sheetOf(opening, moved, closing),
    closed: closed(by === "day" ? to : ends.slice(0, 7)),
    parts: parts.map((p) => ({ ...p, closed: closed(p.key) })),
    modes: modesOf(moved),
    result: sums && profitAndLoss(sums, from, to),
  };
}

export type Balance = {
  label: string;
  fils: number;
  setAside?: { account: string; kind: "reserved" | "hold"; note: string | null };
};
const PENDING: Record<string, string> = { nomod_waiting: "Nomod", card_waiting: "POS", cheque_waiting: "Cheques", to_check: "Unmatched" }; // prettier-ignore

/** What the closing balance of a day is made of: every account that holds money, and what people hold of the school's. */
export async function balances(q: Db | Tx, institutionId: string, day: string): Promise<Record<Column, Balance[]>> {
  const rows = await q.execute<{
    id: string;
    key: string | null;
    type: string;
    name: string;
    holder: string | null;
    active: boolean;
    col: Column;
    fils: string | null;
    aside: string | null;
    note: string | null;
  }>(sql`
    with held as (
      select l.account_id, case when a.key = 'people_owe' then i.party_id end as party_id, ${COLUMN} as col, l.amount_fils as fils
      from book_entry e join book_line l on l.entry_id = e.id join book_account a on a.id = l.account_id
        left join book_item i on i.id = l.item_id
      where e.institution_id = ${institutionId} and (e.entry_date <= ${day} or ${OPENS})
    ), balance as (select account_id, party_id, sum(fils) as fils from held where col is not null group by 1, 2)
    select a.id, a.key, a.type, a.name, coalesce(p.name, s.full_name, a.holder) as holder, a.is_active as active,
      case a.type when 'bank' then 'bank' when 'waiting' then 'pending' when 'to_check' then 'pending' else 'cash' end as col,
      b.fils, x.amount_fils as aside, x.note
    from book_account a left join balance b on b.account_id = a.id left join book_party p on p.id = b.party_id
      left join staff_member s on s.id = p.staff_id
      left join lateral (select amount_fils, note from book_set_aside where account_id = a.id and from_day <= ${day}
        order by from_day desc, created_at desc limit 1) x on true
    where a.institution_id = ${institutionId}
      and (b.fils <> 0 or a.is_active and a.type in ('cash', 'petty_cash', 'bank', 'waiting'))
    order by a.type <> 'cash', a.type <> 'petty_cash', a.sort, a.created_at, holder`);
  const banks = rows.filter((r) => r.type === "bank");
  const parts = (r: (typeof rows)[number]): Balance[] => {
    const [fils, aside] = [num(r.fils), num(r.aside)];
    if (r.col === "pending") return [{ label: PENDING[r.key!]!, fils }];
    if (r.type === "petty_cash") return [{ label: `Petty cash box (${r.holder})`, fils }];
    if (r.col === "cash" && r.key !== "cash") return [{ label: `Cash advance (${r.holder})`, fils }];
    const [held, kept, kind] =
      r.col === "cash"
        ? (["Cash in hand", "Reserved cash", "reserved"] as const)
        : (["Available", "On hold", "hold"] as const);
    const named = (label: string) => (banks.length > 1 && r.col === "bank" ? `${label} (${r.name})` : label);
    return [
      { label: named(held), fils: fils - aside },
      { label: named(kept), fils: aside, setAside: { account: r.id, kind, note: aside ? r.note : null } },
    ];
  };
  const pending = rows.filter((r) => r.col === "pending").sort((a, b) => order(a.key) - order(b.key));
  return {
    cash: rows.filter((r) => r.col === "cash").flatMap(parts),
    bank: banks.flatMap(parts),
    pending: pending.flatMap(parts),
  };
}
const order = (key: string | null) => Object.keys(PENDING).indexOf(key!);

type Fact = {
  id: string;
  kind: EntryKind;
  base: EntryKind;
  what: string;
  note: string | null;
  supplier: string | null;
  who: string | null;
  student: string | null;
  grade: string | null;
  division: string | null;
  /** The day its bill or invoice is dated: its own, or that of what it pays. */
  dated: string | null;
  /** The numbers of the bills and invoices it is about, and how many payments a settlement covers. */
  references: string[] | null;
  covers: number;
  /** The accounts its money left and reached, each once. */
  places: { name: string; place: string; fils: number }[] | null;
};
/** What an entry's other date is, where it is not a bill's or an invoice's. */
const DATE_WORD: Partial<Record<EntryKind, string>> = {
  from_supplier: "Credit note",
  bank_charge: "Bank date",
  bank_interest: "Bank date",
};
/** Whose settlement it is, by what the entry says; the first three are what one said until January 2027. */
const PROVIDER = new Map([
  ["Nomod payout", PENDING.nomod_waiting!],
  ["Card payout", PENDING.card_waiting!],
  ["Cheque cleared", PENDING.cheque_waiting!],
  ...WAITING_KEYS.map((key): [string, string] => [settlementOf(key), PENDING[key]!]),
]);

/** Who or what a transaction is about, in the words of the day's list; what nothing else says is the account it moved. */
function about(f: Fact): Pick<Transaction, "reference" | "particulars" | "more"> {
  const names = (sign: number) => (f.places ?? []).filter((p) => p.fils * sign > 0).map((p) => p.name);
  if (f.student)
    return { reference: f.what, particulars: f.student, more: f.grade ? formatClass(f.grade, f.division) : undefined };
  const reference = (f.references ?? []).join(", ");
  if (f.base === "settle") {
    const payments = f.covers ? `${f.covers} ${f.covers === 1 ? "payment" : "payments"}` : "";
    return { reference: payments, particulars: PROVIDER.get(f.what) ?? f.what, more: f.note ?? undefined };
  }
  if (f.base === "transfer" || f.base === "transfer_in")
    return {
      reference,
      particulars: `${names(-1)[0] ?? f.who} to ${names(1)[0] ?? f.who}`,
      more: f.note ?? undefined,
    };
  const what = f.what === entryLabel(f.base) ? null : f.what;
  const who = f.supplier ?? f.who;
  return {
    reference,
    particulars: who ?? what ?? (f.places ?? [])[0]?.name ?? entryLabel(f.base),
    more: (who && what) || (f.base === "cash_difference" && f.note) || undefined,
  };
}

/** Where the money of a transaction was: "Cash", or "Cash to bank" between two. */
function modeOf(f: Fact, mode: PaymentMode | null): string {
  if (mode && ["fee", "fee_cancel", "refund"].includes(f.base)) return MODES[mode];
  const places = (sign: number) => [...new Set((f.places ?? []).filter((p) => p.fils * sign > 0).map((p) => p.place))].join(", "); // prettier-ignore
  const [from, into] = [places(-1), places(1)];
  return from && into ? `${from} to ${into.toLowerCase()}` : from || into;
}

/** Every transaction of a day that moved money, in the order they were recorded. */
export async function transactions(q: Db | Tx, of: Started, day: string): Promise<Transaction[]> {
  const moved = (await movedIn(q, of, day, day)).map((m) => {
    const { other } = rowsOf(m);
    const amounts = { income: m.income, expenses: m.expenses, other: total(other), transfers: transferOf(m) };
    return { ...m, amounts };
  });
  const listed = moved.filter((m) => Object.values(m.amounts).some(Boolean));
  if (!listed.length) return [];
  const ids = sql.join(listed.map((m) => sql`${m.id}::uuid`), sql`, `); // prettier-ignore
  const itemsOf = (
    select: SQL,
  ) => sql`from book_line l join book_item i on i.id = l.item_id join book_account a on a.id = l.account_id
    where l.entry_id = e.id and ${select}`;
  const facts = await q.execute<Fact>(sql`
    select e.id, e.kind, b.kind as base, b.what, b.note, b.purchased_from as supplier,
      coalesce(b.invoice_date::text, (
        -- or that of what it pays: each item's first entry, when that is the bill, the invoice or the expense itself
        select string_agg(distinct y.day::text, ',' order by y.day::text)
        from (select (select coalesce(o.invoice_date, o.entry_date) from book_line g join book_entry o on o.id = g.entry_id
              where g.item_id = l.item_id and o.id <> e.id and o.kind in ('bill', 'income_later', 'expense', 'person_paid')
              and not exists (select 1 from book_line h join book_entry f on f.id = h.entry_id
                where h.item_id = g.item_id and f.created_at < o.created_at)) as day
          from book_line l where l.entry_id = e.id and l.item_id is not null) y)) as dated,
      coalesce(t.name, s.full_name, other.name) as who, pupil.full_name as student, g.name as grade, d.name as division,
      (select array_agg(distinct i.reference) ${itemsOf(sql`i.reference is not null and a.type not in ('waiting', 'to_check')`)}) as references,
      (select count(distinct i.id)::int ${itemsOf(sql`a.type = 'waiting'`)}) as covers,
      (select jsonb_agg(x) from (
        select a.name, case a.type when 'cash' then 'Cash' when 'petty_cash' then 'Petty cash' when 'bank' then 'Bank'
          when 'owed_to' then 'Cash advance' else 'Pending' end as place, sum(l.amount_fils) as fils
        from book_line l join book_account a on a.id = l.account_id where l.entry_id = e.id and ${COLUMN} is not null
        group by a.id having sum(l.amount_fils) <> 0 order by a.sort) x) as places
    from book_entry e join book_entry b on b.id = coalesce(e.reverses_id, e.id)
      left join book_party t on t.id = coalesce(b.party_id, (select i.party_id ${itemsOf(sql`i.party_id is not null`)} limit 1))
      left join staff_member s on s.id = t.staff_id left join institution other on other.id = t.other_id
      left join payment p on p.id = b.payment_id left join refund r on r.id = b.refund_id
      left join enrolment n on n.id = coalesce(p.enrolment_id, r.enrolment_id)
      left join student pupil on pupil.id = n.student_id left join grade g on g.id = n.grade_id
      left join division d on d.id = n.division_id
    where e.id in (${ids})`);
  const factOf = new Map(facts.map((f) => [f.id, f]));
  return listed.map(({ id, mode, amounts }) => {
    const f = factOf.get(id)!;
    const { more, ...said } = about(f);
    const undone = f.kind === "reversal" ? entryLabel(f.base) : undefined;
    // a salary's invoice date is only the month it counts in for the reports
    const word = DATE_WORD[f.base] ?? (amounts.income ? "Invoice" : "Bill");
    const others = f.base === "salary" ? [] : (f.dated?.split(",") ?? []).filter((d) => d !== day);
    const bill = others.map((d) => `${word} ${formatDate(d)}`).join(", ");
    return {
      id,
      type: entryLabel(f.kind),
      ...said,
      more: [undone ?? more, bill].filter(Boolean).join(", ") || undefined,
      ...(f.base === "settle" && { opens: true }),
      mode: modeOf(f, mode),
      income: amounts.income || null,
      expenses: amounts.expenses || null,
      other: amounts.other || null,
      transfers: amounts.transfers || null,
    };
  });
}
