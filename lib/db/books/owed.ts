// What the school is owed and owes now (A6), and the money accounts and every other book (A7).
import { and, asc, eq, inArray, lt, ne, sql, sum } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import type { Option } from "@/lib/books/forms";
import { bookRows, type Owed } from "@/lib/books/owed";
import type { Db, Tx } from "@/lib/db/client";
import { bookAccount, bookEntry, bookItem, bookLine, bookParty, institution, staffMember } from "@/lib/db/schema";
import { inHand, opens } from "./counted";
import { entriesList } from "./entries";
import { currentOpening } from "./setup";

const who = (of: ReturnType<typeof alias<typeof institution, "of">>) =>
  sql<string | null>`coalesce(${bookParty.name}, ${staffMember.fullName}, ${of.name})`;

/**
 * Every open item of one side, the oldest first: `owed_to` the school, or `owed_by` it. Of a `day`: what was open that
 * evening, beside its sheet, so without the school's money in somebody's hand, which is in the sheet's Cash.
 */
export async function owedItems(
  q: Db | Tx,
  institutionId: string,
  side: "owed_to" | "owed_by",
  day?: string,
): Promise<Owed[]> {
  const then = sql`(${bookEntry.entryDate} <= ${day} or ${opens(sql`${bookEntry.kind}`, sql`${bookEntry.reversesId}`)})`;
  const of = alias(institution, "of");
  const rows = await q
    .select({
      item: bookItem.id,
      key: bookAccount.key,
      partyId: bookItem.partyId,
      who: who(of),
      kind: bookParty.kind,
      what: bookItem.what,
      reference: bookItem.reference,
      dueOn: bookItem.dueOn,
      openedOn: bookItem.openedOn,
      atStart: sql<boolean>`bool_or(${bookEntry.kind} = 'opening')`,
      fils: sum(bookLine.amountFils).mapWith(Number),
    })
    .from(bookItem)
    .innerJoin(bookAccount, eq(bookAccount.id, bookItem.accountId))
    .innerJoin(bookLine, eq(bookLine.itemId, bookItem.id))
    .innerJoin(bookEntry, eq(bookEntry.id, bookLine.entryId))
    .leftJoin(bookParty, eq(bookParty.id, bookItem.partyId))
    .leftJoin(staffMember, eq(staffMember.id, bookParty.staffId))
    .leftJoin(of, eq(of.id, bookParty.otherId))
    .where(
      and(
        eq(bookItem.institutionId, institutionId),
        eq(bookAccount.type, side),
        day ? and(then, sql`not ${inHand(sql`${bookItem.id}`)}`) : undefined,
      ),
    )
    .groupBy(bookItem.id, bookAccount.key, bookParty.name, bookParty.kind, staffMember.fullName, of.name)
    .having(ne(sum(bookLine.amountFils), "0"))
    .orderBy(asc(bookItem.openedOn), asc(bookItem.createdAt));
  return rows as Owed[]; // only Raiz's own accounts, which have a key, hold items
}

const MONEY = ["cash", "bank", "petty_cash"] as const;

/** The money accounts in use: what each held when Accounts started, and holds today. */
export async function moneyAccounts(q: Db | Tx, institutionId: string, today: string) {
  const openingId = await currentOpening(q, institutionId);
  const part = (cond: ReturnType<typeof sql>) =>
    sql<string>`coalesce(sum(${bookLine.amountFils}) filter (where ${cond}), 0)`.mapWith(Number);
  return q
    .select({
      id: bookAccount.id,
      name: bookAccount.name,
      type: bookAccount.type,
      holder: bookAccount.holder,
      start: part(sql`${bookEntry.id} = ${openingId}`),
      now: part(sql`${bookEntry.entryDate} <= ${today}`), // a late fee of a closed evening counts tomorrow
    })
    .from(bookAccount)
    .leftJoin(bookLine, eq(bookLine.accountId, bookAccount.id))
    .leftJoin(bookEntry, eq(bookEntry.id, bookLine.entryId))
    .where(
      and(
        eq(bookAccount.institutionId, institutionId),
        inArray(bookAccount.type, [...MONEY]),
        eq(bookAccount.isActive, true),
      ),
    )
    .groupBy(bookAccount.id)
    .orderBy(asc(bookAccount.sort), asc(bookAccount.createdAt));
}

/** Every book there is, in the groups its picker shows. */
export async function bookList(q: Db | Tx, institutionId: string): Promise<{ title: string; books: Option[] }[]> {
  const of = alias(institution, "of");
  const [accounts, parties] = await Promise.all([
    q
      .select({ value: bookAccount.id, label: bookAccount.name, type: bookAccount.type })
      .from(bookAccount)
      .where(eq(bookAccount.institutionId, institutionId))
      .orderBy(asc(bookAccount.sort), asc(bookAccount.createdAt)),
    q
      .select({ value: bookParty.id, label: who(of) })
      .from(bookParty)
      .leftJoin(staffMember, eq(staffMember.id, bookParty.staffId))
      .leftJoin(of, eq(of.id, bookParty.otherId))
      .where(eq(bookParty.institutionId, institutionId))
      .orderBy(asc(who(of))),
  ]);
  const ofType = (types: readonly string[]) =>
    accounts.filter((a) => types.includes(a.type)).map(({ value, label }) => ({ value, label }));
  const counts = ["income", "expense"];
  return [
    { title: "Money accounts", books: ofType(MONEY) },
    { title: "People and suppliers", books: parties.map((p) => ({ value: p.value, label: p.label! })) },
    { title: "Income and expenses", books: ofType(counts) },
    {
      title: "Other accounts",
      books: ofType([...new Set(accounts.map((a) => a.type))].filter((t) => ![...MONEY, ...counts].includes(t))),
    },
  ].filter((g) => g.books.length);
}

/**
 * The book of an account or of a party (a supplier, a person, the other institution) for a month, or from the start:
 * what was brought forward, every entry that touched it, the balance after each. Null when it is not in these books.
 */
export async function bookOf(q: Db | Tx, institutionId: string, id: string, month: string | null) {
  const of = alias(institution, "of");
  const [[account], [party]] = await Promise.all([
    q
      .select({ name: bookAccount.name, type: bookAccount.type })
      .from(bookAccount)
      .where(and(eq(bookAccount.id, id), eq(bookAccount.institutionId, institutionId))),
    q
      .select({ name: who(of), kind: bookParty.kind, isActive: bookParty.isActive })
      .from(bookParty)
      .leftJoin(staffMember, eq(staffMember.id, bookParty.staffId))
      .leftJoin(of, eq(of.id, bookParty.otherId))
      .where(and(eq(bookParty.id, id), eq(bookParty.institutionId, institutionId))),
  ]);
  if (!account && !party) return null;
  const own = account ? eq(bookLine.accountId, id) : eq(bookItem.partyId, id);
  const before = q
    .select({ fils: sum(bookLine.amountFils).mapWith(Number) })
    .from(bookLine)
    .innerJoin(bookEntry, eq(bookEntry.id, bookLine.entryId))
    .leftJoin(bookItem, eq(bookItem.id, bookLine.itemId));
  const [[forward], entries, [owes]] = await Promise.all([
    month ? before.where(and(own, lt(bookEntry.entryDate, `${month}-01`))) : [{ fils: 0 }],
    entriesList(q, institutionId, account ? { month, account: id } : { month, party: id }),
    // read from whoever owes the other now; once nothing is owed, from what they owed most often
    account
      ? []
      : q
          .select({
            side: sum(bookItem.side).mapWith(Number),
            fils: sql<number>`(select coalesce(sum(l.amount_fils), 0) from book_line l join book_item i on i.id = l.item_id
              where i.party_id = ${id})`.mapWith(Number),
          })
          .from(bookItem)
          .where(eq(bookItem.partyId, id)),
  ]);
  const sign = (account ? ["income", "owed_by", "own"].includes(account.type) : (owes.fils || owes.side) < 0) ? -1 : 1;
  const name = (account?.name ?? party.name)!;
  const rows = entries.reverse().map((e) => ({
    id: e.id,
    date: e.date,
    kind: e.kind,
    late: e.late,
    // the book's own name says nothing on its own lines
    details: e.details.filter((d) => ![name, `from ${name}`, `into ${name}`].includes(d)),
    fils: e.lines.reduce((total, l) => total + ((account ? l.accountId : l.partyId) === id ? l.fils : 0), 0),
  }));
  return {
    name,
    holdsMoney: !!account && (MONEY as readonly string[]).includes(account.type),
    /** What the balance of a person's or supplier's book is. */
    balanceIs: account ? null : sign > 0 ? "what they owe the school" : "what the school owes them",
    party: party?.kind === "outside" ? { name: party.name!, isActive: party.isActive } : null,
    ...bookRows(forward?.fils ?? 0, rows, sign),
  };
}
