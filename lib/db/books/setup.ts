// What Setup (A10) shows of one institution's books.
import { and, asc, eq, getTableColumns, isNull, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { db, type Db, type Tx } from "@/lib/db/client";
import { paidAdvances } from "@/lib/db/hr/salaries";
import { bookAccount, bookEntry, bookItem, bookLine, bookParty, books, dayClose, staffMember } from "@/lib/db/schema";

/** The opening entry that stands: not one a later save has reversed. */
export async function currentOpening(q: Db | Tx, institutionId: string): Promise<string | null> {
  const undone = alias(bookEntry, "undone");
  const [e] = await q
    .select({ id: bookEntry.id })
    .from(bookEntry)
    .leftJoin(undone, eq(undone.reversesId, bookEntry.id))
    .where(and(eq(bookEntry.institutionId, institutionId), eq(bookEntry.kind, "opening"), isNull(undone.id)));
  return e?.id ?? null;
}

export async function booksSetup(institutionId: string) {
  const ofInstitution = eq(bookAccount.institutionId, institutionId);
  const [[started], [closed], accounts, directors, openingId, advances] = await Promise.all([
    db()
      .select({ goLive: books.goLive, yearMonth: books.yearMonth })
      .from(books)
      .where(eq(books.institutionId, institutionId)),
    db().select({ id: dayClose.id }).from(dayClose).where(eq(dayClose.institutionId, institutionId)).limit(1),
    db()
      .select({
        ...getTableColumns(bookAccount),
        used: sql<boolean>`exists (select 1 from book_line l where l.account_id = book_account.id)`,
        /** Who holds a petty cash box, by the value they are picked by; null while it has only the name once typed. */
        held: sql<
          string | null
        >`(select coalesce(p.staff_id, p.id) from book_party p where p.id = book_account.holder_id)`,
      })
      .from(bookAccount)
      .where(ofInstitution)
      .orderBy(asc(bookAccount.sort), asc(bookAccount.createdAt)),
    db()
      .select({ id: bookParty.id, name: bookParty.name, isActive: bookParty.isActive })
      .from(bookParty)
      .where(and(eq(bookParty.institutionId, institutionId), eq(bookParty.kind, "director")))
      .orderBy(asc(bookParty.name)),
    currentOpening(db(), institutionId),
    paidAdvances(db(), institutionId),
  ]);
  const opening = openingId
    ? await db()
        .select({
          id: bookLine.id,
          accountId: bookLine.accountId,
          key: bookAccount.key,
          account: bookAccount.name,
          fils: bookLine.amountFils,
          who: sql<string | null>`coalesce(${bookParty.name}, ${staffMember.fullName})`,
          /** Who they are picked by: the staff record, else the books' own name (a director, or one typed before people were picked). */
          person: sql<
            string | null
          >`case ${bookParty.kind} when 'staff' then ${bookParty.staffId} else ${bookParty.id} end`,
          what: bookItem.what,
          dueOn: bookItem.dueOn,
          /** An advance HR paid out: Raiz keeps it on the list by itself. */
          advance: sql<boolean>`exists (select 1 from salary_advance a where a.item_id = ${bookItem.id})`,
        })
        .from(bookLine)
        .innerJoin(bookAccount, eq(bookAccount.id, bookLine.accountId))
        .leftJoin(bookItem, eq(bookItem.id, bookLine.itemId))
        .leftJoin(bookParty, eq(bookParty.id, bookItem.partyId))
        .leftJoin(staffMember, eq(staffMember.id, bookParty.staffId))
        .where(eq(bookLine.entryId, openingId))
        .orderBy(asc(bookAccount.sort), asc(bookParty.name), asc(bookItem.what))
    : [];
  return {
    goLive: started?.goLive ?? null,
    yearMonth: started?.yearMonth ?? 4,
    advances,
    /** A day is closed: the opening list stays as it is. */
    closed: !!closed,
    openingId,
    opening,
    money: accounts.filter((a) => ["cash", "bank", "petty_cash"].includes(a.type)),
    vat: accounts.filter((a) => a.key === "vat_reclaim" || a.key === "vat_owed"),
    directors,
    categories: accounts.filter((a) => a.type === "expense"),
    income: accounts.filter((a) => a.type === "income"),
  };
}
export type BooksSetup = Awaited<ReturnType<typeof booksSetup>>;
