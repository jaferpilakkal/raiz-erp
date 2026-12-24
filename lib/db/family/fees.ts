// What a family owes and has paid, in Fee accounts' own figures: the rows F1 reads while the child is at school in the
// year, `leftBalance` once it is over, F2's terms and payments for the parent's Fees (P4). Nothing of the office is read out.
import { inArray } from "drizzle-orm";
import { today } from "@/lib/db/applications";
import { db, type Db, type Tx } from "@/lib/db/client";
import { feeRows, pendingOf, studentMovements, studentPayments, yearFees } from "@/lib/db/collection";
import { enrolment } from "@/lib/db/schema";
import { splitFees } from "@/lib/documents/letter";
import { MODE } from "@/lib/documents/receipt";
import { firstName } from "@/lib/families/labels";
import type { Term } from "@/lib/fees/terms";
import { formatMoney } from "@/lib/format";
import { yearOn } from "@/lib/years";
import { cardsOf, familyScope, familyYear, type FamilyYear } from "./children";

const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);

/**
 * For each of these years: `pending` is what is due today, `toMonth` what is owed up to this month (F1's monthly view),
 * both 0 or more; a year that is over owes its whole balance (one withdrawn from a day to come is not over yet). `terms`
 * are the ones not fully paid and `byTerm` what each has left; `total` and `paid` the year's. `q` is the transaction
 * that collects, so the figures are those under its locks.
 */
export async function familyOwed(
  years: Pick<FamilyYear, "enrolmentId" | "live" | "balance">[],
  day: string,
  q: Db | Tx = db(),
) {
  const rows = years.length
    ? await feeRows(
        [
          inArray(
            enrolment.id,
            years.map((y) => y.enrolmentId),
          ),
        ],
        day,
        day.slice(0, 7),
        q,
      )
    : [];
  return new Map(
    years.map((y) => {
      const row = rows.find((r) => r.id === y.enrolmentId)!;
      const terms = row.terms.flatMap((t, i) => (t.total > t.paid ? [(i + 1) as Term] : []));
      const balance = Math.max(y.balance, 0);
      const figures = { total: sum(row.terms.map((t) => t.total)), paid: sum(row.terms.map((t) => t.paid)) };
      // a term paid above its total counts against the others, as at the counter: never more than the year still owes
      const left = Math.max(figures.total - figures.paid, 0);
      const owed = y.live
        ? { pending: Math.min(pendingOf(row.terms), left), toMonth: Math.min(row.pending, left) }
        : { pending: balance, toMonth: balance };
      const byTerm = row.terms.map((t) => Math.max(t.total - t.paid, 0));
      /** The last term that has begun; 0 before the first. */
      const term = row.terms.findLastIndex((t) => t.due) + 1;
      return [y.enrolmentId, { ...owed, ...figures, terms, byTerm, term }];
    }),
  );
}

/**
 * P4: a table for each institution, the two headline figures (their sums) and the payments of every year in scope. A
 * row is the year Home shows of a child, and any other with something due now, earlier or over with a balance, or to
 * come and already paid into. With two years on the page, or one that is over, every row says which it is, and what is
 * left of earlier years alone comes first (stage 5, Y11).
 */
export async function familyFees(family: { familyId: string }, day = today()) {
  const years = await familyScope(family, day);
  const owed = await familyOwed(years, day);
  const cards = cardsOf(years, day);
  const yearAgo = `${Number(day.slice(0, 4)) - 1}${day.slice(4)}`;
  const rows = years.flatMap((y) => {
    const o = owed.get(y.enrolmentId)!;
    const card = cards.find((c) => c.studentId === y.studentId && c.institutionId === y.institutionId);
    const past = !y.live || (!!card && y.startDate < card.startDate);
    return y === card || o.toMonth > 0 || o.pending > 0 || (past ? o.total !== o.paid : o.paid > 0)
      ? [{ y, month: o.toMonth, pending: o.pending, paid: o.paid, total: o.total }]
      : [];
  });
  const oneYear = new Set(rows.map((r) => r.y.yearLabel)).size === 1 && rows.every((r) => r.y.endDate >= day);
  const tables = [...Map.groupBy(rows, (r) => r.y.institutionId).values()]
    .map((own) => {
      const main = yearOn(
        own.map((r) => r.y),
        day,
      )!;
      return {
        institutionId: main.institutionId,
        institutionName: main.institutionName,
        startDate: main.startDate,
        endDate: main.endDate,
        /** Nothing of it but earlier years: all that is owed is owed now. */
        over: main.endDate < day,
        rows: own
          .sort((a, b) => a.y.name.localeCompare(b.y.name) || b.y.startDate.localeCompare(a.y.startDate))
          .map(({ y, ...figures }) => ({
            enrolmentId: y.enrolmentId,
            name: firstName(y.name),
            grade: y.gradeName,
            yearLabel: oneYear ? null : y.yearLabel,
            lastYear: y.endDate < day && y.endDate >= yearAgo,
            ...figures,
          })),
      };
    })
    // then by the first child's name, as Home's cards are
    .sort((a, b) => Number(b.over) - Number(a.over) || a.rows[0]!.name.localeCompare(b.rows[0]!.name));
  return {
    tables,
    pending: sum(rows.map((r) => r.pending)),
    toMonth: sum(rows.map((r) => r.month)),
    payments: await paymentsOf(years),
  };
}

/** Receipts and refunds of these years, the newest first. A carry between terms moves nothing in or out. */
async function paymentsOf(years: FamilyYear[]) {
  const lists = await Promise.all(
    years.map(async (y) => {
      const [payments, movements] = await Promise.all([
        studentPayments(y.enrolmentId),
        studentMovements(y.enrolmentId),
      ]);
      const child = firstName(y.name);
      return [
        ...payments.map((p) => ({
          id: p.id,
          on: p.receivedOn,
          at: +p.createdAt,
          child,
          method: MODE[p.mode],
          amount: p.amount,
          no: p.receiptNo,
          refund: false,
          cancelled: !!p.cancelled,
          receiptId: p.documentId, // none for one carried over from before the system
          letterId: null,
          creditNoteId: p.cancelled?.creditNoteId ?? null,
        })),
        ...movements.flatMap((m) =>
          m.kind === "refund"
            ? [
                {
                  id: m.id,
                  on: m.on,
                  at: +m.at,
                  child,
                  method: MODE[m.mode],
                  amount: m.amount,
                  no: m.creditNoteNo,
                  refund: true,
                  cancelled: false,
                  receiptId: null,
                  letterId: m.letterId,
                  creditNoteId: m.creditNoteId,
                },
              ]
            : [],
        ),
      ];
    }),
  );
  return lists.flat().sort((a, b) => b.on.localeCompare(a.on) || b.at - a.at || a.child.localeCompare(b.child));
}

/** A child's year opened: its terms and the fee lines as the letter names them. Null outside the family's scope. */
export async function childFees(family: { familyId: string }, enrolmentId: string, day = today()) {
  const y = await familyYear(family, enrolmentId, day);
  const read = y && (await yearFees(y.enrolmentId, day));
  if (!y || !read) return null;
  const letter = read.plan && splitFees(read.plan.letter);
  return {
    name: firstName(y.name),
    yearLabel: y.yearLabel,
    terms: read.terms.map((t) => {
      const left = Math.max(t.total - t.paid, 0);
      // a year that is over owes all of it, whether or not the term has come
      const status = t.overpaid
        ? `Overpaid ${formatMoney(t.overpaid)}`
        : !t.total
          ? "—"
          : !left
            ? "Paid"
            : y.live
              ? t.due
                ? "Pending"
                : "Later"
              : y.balance > 0
                ? "Pending"
                : "—"; // another term of the year holds what this one lacks
      return { n: t.n, months: t.months, total: t.total, paid: t.paid, left, status };
    }),
    lines: letter
      ? [...letter.left, ...letter.right.filter((l) => l.label.startsWith("Total")), ...letter.discounts]
      : [],
  };
}
