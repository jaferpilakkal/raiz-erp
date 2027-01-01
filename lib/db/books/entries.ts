// The list of everything in an institution's books (A3), and what its filters offer.
import { ONLINE_TAKER } from "@/lib/documents/receipt";
import {
  and,
  asc,
  desc,
  eq,
  exists,
  gte,
  inArray,
  isNotNull,
  isNull,
  lt,
  max,
  or,
  sql,
  type SQL,
  type SQLWrapper,
} from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { accountOptions, bySide, FORMS, sideName, type FormKind, type Option, type Side } from "@/lib/books/forms";
import { detailsOf, movedOf, type EntryKind, type Moved } from "@/lib/books/kinds";
import type { Tick } from "@/lib/books/reports";
import type { AccountKey } from "@/lib/books/rules";
import type { Db, Tx } from "@/lib/db/client";
import {
  bookAccount,
  bookEntry,
  bookEntryCheck,
  bookItem,
  bookLine,
  bookParty,
  books,
  enrolment,
  institution,
  payment,
  refund,
  student,
  staffMember,
  userProfile,
} from "@/lib/db/schema";
import type { EntryFilters } from "@/lib/validators/books";

export type EntryRow = {
  id: string;
  kind: EntryKind;
  date: string;
  /** The date on its bill or invoice; null on an entry that has none. */
  invoiceDate: string | null;
  late: boolean;
  what: string;
  who: string[];
  details: string[];
  moved: Moved;
  /** One side's total, both being equal; of a VAT payment or refund, the money that moved. */
  fils: number;
  /** What its expense categories took, VAT and all: less than nothing when money came back or it is a reversal. */
  spent: number;
  to: Side[];
  from: Side[];
  lines: { accountId: string; partyId: string | null; fils: number }[];
  bill: { beforeVat: number; vat: number; deduction: number; extra: number } | null;
  deductionReason: string | null;
  extraReason: string | null;
  note: string | null;
  hasPhoto: boolean;
  savedBy: string;
  savedAt: Date;
  /** The entry this one reverses, and the day this one was reversed. */
  reverses: { kind: EntryKind; date: string } | null;
  reversedOn: string | null;
  /** The receipt of a fee entry is cancelled. */
  cancelled: boolean;
};

const HOLDS_MONEY = ["cash", "bank", "petty_cash", "waiting", "to_check"];
const COUNTS = ["income", "expense"];
/** What a VAT payment or refund settles; its other line is the money, a stand-in for a money account included. */
const VAT_SETTLED = ["vat_owed", "vat_reclaim", "vat_difference"];

/** Of these books' expenses, those whose VAT tick was on, or off (the client, 18 Dec 2026); a reversal goes with what it reverses. */
export const vatTick = (tick: Tick, id: SQLWrapper, reversesId: SQLWrapper) =>
  sql`exists (select 1 from book_entry o where o.id = coalesce(${reversesId}, ${id}) and (o.vat_fils > 0) = ${tick === "with"}
    and o.kind in ('expense', 'bill', 'from_supplier', 'paid_by_other', 'person_paid'))`;

/** Everybody the books know, by the name their own record has now. */
const parties = (q: Db | Tx, institutionId: string) => {
  const of = alias(institution, "of");
  return q
    .select({ id: bookParty.id, name: sql<string>`coalesce(${bookParty.name}, ${staffMember.fullName}, ${of.name})` })
    .from(bookParty)
    .leftJoin(staffMember, eq(staffMember.id, bookParty.staffId))
    .leftJoin(of, eq(of.id, bookParty.otherId))
    .where(eq(bookParty.institutionId, institutionId));
};

/** What the other institution entered in these books that nobody here has looked at, the oldest first (A1). */
export function enteredByOther(q: Db | Tx, institutionId: string) {
  const undo = alias(bookEntry, "undo");
  const of = alias(institution, "of");
  return q
    .select({
      id: bookEntry.id,
      by: sql<string>`${of.name}`,
      kind: bookEntry.kind,
      what: bookEntry.what,
      fils: sql<number>`(select sum(l.amount_fils) from book_line l where l.entry_id = ${bookEntry.id} and l.amount_fils > 0)`.mapWith(Number), // prettier-ignore
      on: bookEntry.entryDate,
    })
    .from(bookEntry)
    .innerJoin(bookParty, eq(bookParty.id, bookEntry.partyId))
    .innerJoin(of, eq(of.id, bookParty.otherId))
    .leftJoin(bookEntryCheck, eq(bookEntryCheck.entryId, bookEntry.id))
    .leftJoin(undo, eq(undo.reversesId, bookEntry.id))
    .where(
      and(
        eq(bookEntry.institutionId, institutionId),
        eq(bookEntry.byOther, true),
        isNull(bookEntryCheck.id),
        isNull(undo.id), // its reversal is the one to look at
      ),
    )
    .orderBy(asc(bookEntry.entryDate), asc(bookEntry.createdAt));
}

/** The entries the filters leave, newest first; at most `limit` of them. */
export async function entriesList(
  q: Db | Tx,
  institutionId: string,
  f: EntryFilters & { party?: string; ids?: string[] },
  limit?: number,
) {
  const people = await parties(q, institutionId);
  const nameOf = new Map(people.map((p) => [p.id, p.name]));
  const lineWith = (cond: SQL) =>
    exists(
      q
        .select({ one: sql`1` })
        .from(bookLine)
        .leftJoin(bookItem, eq(bookItem.id, bookLine.itemId))
        .where(and(eq(bookLine.entryId, bookEntry.id), cond)),
    );
  const them = people.filter((p) => p.name === f.who).map((p) => p.id);
  const where = and(
    eq(bookEntry.institutionId, institutionId),
    f.month ? gte(bookEntry.entryDate, `${f.month}-01`) : undefined,
    f.month ? lt(bookEntry.entryDate, sql`(${`${f.month}-01`}::date + interval '1 month')::date`) : undefined,
    f.category ? lineWith(eq(bookLine.accountId, f.category)) : undefined,
    f.account ? lineWith(eq(bookLine.accountId, f.account)) : undefined,
    f.party ? lineWith(eq(bookItem.partyId, f.party)) : undefined,
    f.ids ? inArray(bookEntry.id, f.ids) : undefined,
    f.tick ? vatTick(f.tick, bookEntry.id, bookEntry.reversesId) : undefined,
    f.who
      ? or(
          eq(bookEntry.purchasedFrom, f.who),
          them.length ? inArray(bookEntry.partyId, them) : undefined,
          them.length ? lineWith(inArray(bookItem.partyId, them)) : undefined,
        )
      : undefined,
  );
  const newest = [desc(bookEntry.entryDate), desc(bookEntry.createdAt), desc(bookEntry.id)];
  const original = alias(bookEntry, "original");
  const undo = alias(bookEntry, "undo");
  const entries = q
    .select({
      entry: bookEntry,
      student: student.fullName,
      savedBy: userProfile.fullName,
      reversesKind: original.kind,
      reversesDate: original.entryDate,
      reversedOn: undo.entryDate,
      cancelledAt: payment.cancelledAt,
    })
    .from(bookEntry)
    .leftJoin(userProfile, eq(userProfile.userId, bookEntry.createdBy))
    .leftJoin(original, eq(original.id, bookEntry.reversesId))
    .leftJoin(undo, eq(undo.reversesId, bookEntry.id))
    .leftJoin(payment, eq(payment.id, bookEntry.paymentId))
    .leftJoin(refund, eq(refund.id, bookEntry.refundId))
    .leftJoin(enrolment, eq(enrolment.id, sql`coalesce(${payment.enrolmentId}, ${refund.enrolmentId})`))
    .leftJoin(student, eq(student.id, enrolment.studentId))
    .where(where)
    .orderBy(...newest)
    .$dynamic();
  const ids = q
    .select({ id: bookEntry.id })
    .from(bookEntry)
    .where(where)
    .orderBy(...newest)
    .$dynamic();
  const lines = q
    .select({
      entryId: bookLine.entryId,
      accountId: bookLine.accountId,
      fils: bookLine.amountFils,
      account: bookAccount.name,
      key: bookAccount.key,
      type: bookAccount.type,
      item: bookItem.what,
      partyId: bookItem.partyId,
    })
    .from(bookLine)
    .innerJoin(bookAccount, eq(bookAccount.id, bookLine.accountId))
    .leftJoin(bookItem, eq(bookItem.id, bookLine.itemId))
    .where(inArray(bookLine.entryId, limit ? ids.limit(limit) : ids))
    .orderBy(sql`abs(${bookLine.amountFils}) desc`, asc(bookAccount.sort));

  const [rows, all] = await Promise.all([limit ? entries.limit(limit) : entries, lines]);
  const linesOf = Map.groupBy(all, (l) => l.entryId);
  return rows.map(({ entry: e, ...r }): EntryRow => {
    const named = (linesOf.get(e.id) ?? []).map((l) => ({
      ...l,
      // a day's difference is known by its day, everything else by its account and whose it is
      name:
        l.key === "cash_over_short" && l.item
          ? l.item
          : sideName(l.key as AccountKey | null, l.account, l.partyId && nameOf.get(l.partyId)),
    }));
    const { to, from } = bySide(named);
    const money = (sign: number) => [
      ...new Set(named.filter((l) => HOLDS_MONEY.includes(l.type) && l.fils * sign > 0).map((l) => l.name)),
    ];
    const who = [r.student, e.partyId && nameOf.get(e.partyId), e.purchasedFrom].filter((x): x is string => !!x);
    const paidBy = (e.kind === "expense" || e.kind === "person_paid") && e.partyId && nameOf.get(e.partyId);
    const reverses = r.reversesKind && { kind: r.reversesKind, date: r.reversesDate! };
    const settles = !!FORMS[(r.reversesKind ?? e.kind) as FormKind]?.settles;
    const moved = named.reduce((sum, l) => sum + (VAT_SETTLED.includes(l.key ?? "") ? 0 : l.fils), 0);
    const [left, into] = [money(-1), money(1)];
    return {
      id: e.id,
      kind: e.kind,
      moved: movedOf(left, into),
      date: e.entryDate,
      invoiceDate: e.invoiceDate,
      late: e.late,
      what: e.what,
      who,
      details: detailsOf({
        kind: e.kind,
        what: e.what,
        paidBy: paidBy || null,
        who: who.filter((name) => name !== paidBy),
        categories: [...new Set(named.filter((l) => COUNTS.includes(l.type)).map((l) => l.name))],
        from: left,
        into,
      }),
      fils: settles ? Math.abs(moved) : to.reduce((sum, s) => sum + s.fils, 0),
      spent: named.reduce((sum, l) => sum + (l.type === "expense" || l.key === "vat_reclaim" ? l.fils : 0), 0),
      to,
      from,
      lines: named.map(({ accountId, partyId, fils }) => ({ accountId, partyId, fils })),
      bill:
        e.beforeVatFils === null
          ? null
          : { beforeVat: e.beforeVatFils, vat: e.vatFils!, deduction: e.deductionFils!, extra: e.extraFils! },
      deductionReason: e.deductionReason,
      extraReason: e.extraReason,
      note: e.note,
      hasPhoto: !!e.billPath,
      savedBy: r.savedBy ?? ONLINE_TAKER, // a fee paid online was saved by nobody
      savedAt: e.createdAt,
      reverses: reverses || null,
      reversedOn: r.reversedOn,
      cancelled: r.cancelledAt !== null,
    };
  });
}

/** What the filters offer: the months since the books started, every account used or not, everybody named in an entry. */
export async function entryFilters(q: Db | Tx, institutionId: string, today: string) {
  const ofThis = eq(bookEntry.institutionId, institutionId);
  const [[b], [{ last }], accounts, people, shops] = await Promise.all([
    q.select({ goLive: books.goLive }).from(books).where(eq(books.institutionId, institutionId)),
    q
      .select({ last: max(bookEntry.entryDate) })
      .from(bookEntry)
      .where(ofThis),
    q
      .select({ id: bookAccount.id, name: bookAccount.name, type: bookAccount.type })
      .from(bookAccount)
      .where(eq(bookAccount.institutionId, institutionId))
      .orderBy(asc(bookAccount.sort), asc(bookAccount.createdAt)),
    parties(q, institutionId),
    q
      .selectDistinct({ name: bookEntry.purchasedFrom })
      .from(bookEntry)
      .where(and(ofThis, isNotNull(bookEntry.purchasedFrom))),
  ]);
  const months: string[] = [];
  const end = (last && last > today ? last : today).slice(0, 7); // a late fee of a closed evening counts tomorrow
  for (let m = (b?.goLive ?? today).slice(0, 7); m <= end;) {
    months.unshift(m);
    const [y, n] = m.split("-").map(Number);
    m = n === 12 ? `${y + 1}-01` : `${y}-${String(n + 1).padStart(2, "0")}`;
  }
  const options = (counts: boolean): Option[] =>
    accountOptions(accounts.filter((a) => COUNTS.includes(a.type) === counts));
  return {
    months,
    categories: options(true),
    accounts: options(false),
    who: [...new Set([...people, ...shops].map((p) => p.name!))].sort((a, z) => a.localeCompare(z)),
  };
}
