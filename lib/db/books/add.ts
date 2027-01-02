// What the books offer the Add forms (A2) now: the page draws its pickers from it, and the save looks the chosen values
// up in it again, so a value that is not offered is never posted.
import { and, asc, eq, inArray, ne, sql, sum } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { accountOptions, sideName, type Choices, type OpenItem, type Option } from "@/lib/books/forms";
import { canHold } from "@/lib/books/opening";
import type { AccountKey } from "@/lib/books/rules";
import type { Db, Tx } from "@/lib/db/client";
import { unsettledVat } from "./vat";
import {
  bookAccount,
  bookEntry,
  bookItem,
  bookLine,
  bookParty,
  books,
  institution,
  staffMember,
} from "@/lib/db/schema";
import { formatFils } from "@/lib/format";
import { pickable } from "./people";

const MONEY = ["cash", "bank", "petty_cash"];
/**
 * Open items that can stand in for a money account: a counted difference, an amount nobody has placed yet. Not a
 * receipt's own money: its account choice keeps the receipt with its money, and its day's count right.
 */
const STAND_INS: AccountKey[] = ["cash_over_short", "to_check"];
/** Expenses Raiz works out itself: a count's difference, a return's. Never picked as a bill's category. */
const WORKED_OUT = ["cash_over_short", "vat_difference"];

/** Every item of the institution that is still open, the one due or started first on top. */
export async function openItems(q: Db | Tx, institutionId: string): Promise<OpenItem[]> {
  const of = alias(institution, "of");
  const fils = sum(bookLine.amountFils).mapWith(Number);
  const rows = await q
    .select({
      item: bookItem.id,
      key: bookAccount.key,
      partyId: bookItem.partyId,
      who: sql<string | null>`coalesce(${bookParty.name}, ${staffMember.fullName}, ${of.name})`,
      person: sql<
        string | null
      >`case ${bookParty.kind} when 'director' then ${bookParty.id} else ${bookParty.staffId} end`,
      given: sql<boolean>`bool_or(${bookEntry.kind} = 'to_person')`,
      what: bookItem.what,
      dueOn: bookItem.dueOn,
      receipt: sql<boolean>`${bookItem.paymentId} is not null or ${bookItem.refundId} is not null`,
      fils,
    })
    .from(bookItem)
    .innerJoin(bookAccount, eq(bookAccount.id, bookItem.accountId))
    .innerJoin(bookLine, eq(bookLine.itemId, bookItem.id))
    .innerJoin(bookEntry, eq(bookEntry.id, bookLine.entryId))
    .leftJoin(bookParty, eq(bookParty.id, bookItem.partyId))
    .leftJoin(staffMember, eq(staffMember.id, bookParty.staffId))
    .leftJoin(of, eq(of.id, bookParty.otherId))
    .where(eq(bookItem.institutionId, institutionId))
    .groupBy(bookItem.id, bookAccount.key, bookParty.id, staffMember.fullName, of.name)
    .having(ne(sum(bookLine.amountFils), "0"))
    .orderBy(sql`coalesce(${bookItem.dueOn}, ${bookItem.openedOn})`, asc(bookItem.createdAt));
  return rows as OpenItem[]; // only Raiz's own accounts, which have a key, hold items
}

/**
 * Salaries to pay typed at Setup and still open, and the months nobody has marked Paid that were finalized before the
 * books knew them: its Paid takes those off the list. A month finalized since has an item of its own.
 */
export async function typedSalaries(q: Db | Tx, institutionId: string, open: OpenItem[]) {
  const runs = await q.execute<{ item: string | null; month: string; paid: boolean }>(sql`
    select r.item_id as item, to_char(r.month, 'YYYY-MM') as month,
      exists (select 1 from salary_paid p where p.run_id = r.id) as paid
    from salary_run r where r.institution_id = ${institutionId}`);
  return {
    typed: open.filter((o) => o.key === "salaries_to_pay" && !runs.some((r) => r.item === o.item)),
    unpaid: runs.flatMap((r) => (r.item || r.paid ? [] : [r.month])),
  };
}

export async function formChoices(q: Db | Tx, institutionId: string): Promise<Choices> {
  // shortcut: Raiz has two institutions, so "the other" is the first that keeps books; a third needs a picker
  const [other] = await q
    .select({ id: institution.id, name: institution.name })
    .from(institution)
    .innerJoin(books, eq(books.institutionId, institution.id))
    .where(ne(institution.id, institutionId))
    .orderBy(asc(institution.name))
    .limit(1);
  const [accounts, outsiders, people, open, vat] = await Promise.all([
    q
      .select()
      .from(bookAccount)
      .where(inArray(bookAccount.institutionId, [institutionId, ...(other ? [other.id] : [])]))
      .orderBy(asc(bookAccount.sort), asc(bookAccount.createdAt)),
    q
      .select({ name: sql<string>`${bookParty.name}` })
      .from(bookParty)
      .where(
        and(eq(bookParty.institutionId, institutionId), eq(bookParty.kind, "outside"), eq(bookParty.isActive, true)),
      )
      .orderBy(asc(bookParty.name)),
    pickable(q, institutionId),
    openItems(q, institutionId),
    unsettledVat(q, institutionId),
  ]);
  const { typed, unpaid } = await typedSalaries(q, institutionId, open);
  const alone = new Set(typed.filter((o) => !unpaid.some((m) => canHold(m, o.what))).map((o) => o.item));
  const own = accounts.filter((a) => a.institutionId === institutionId);
  const categoriesOf = (id: string) =>
    accounts
      .filter((a) => a.institutionId === id && a.type === "expense" && a.isActive && !WORKED_OUT.includes(a.key!))
      .map((a) => ({ value: a.id, label: a.name }));
  return {
    names: Object.fromEntries(own.filter((a) => a.key).map((a) => [a.key, a.name])),
    money: [
      ...own.filter((a) => MONEY.includes(a.type) && a.isActive).map((a) => ({ value: a.id, label: a.name })),
      ...open
        .filter((o) => STAND_INS.includes(o.key) && !o.receipt)
        .map((o) => ({ value: o.item, label: o.key === "to_check" ? `Unmatched: ${o.what}` : o.what, left: o.fils })),
    ],
    categories: categoriesOf(institutionId),
    income: own.filter((a) => a.type === "income" && a.isActive).map((a) => ({ value: a.id, label: a.name })),
    people,
    known: outsiders.map((p) => p.name),
    open: open.map((o) => (alone.has(o.item) ? { ...o, alone: true } : o)),
    other: other ? { ...other, categories: categoriesOf(other.id) } : null,
    vat,
  };
}

/** What an adjustment entry can move: every account kept as one sum, and every item still open. */
export async function adjustmentPlaces(
  q: Db | Tx,
  institutionId: string,
): Promise<Record<"accounts" | "items", Option[]>> {
  const accounts = await q
    .select()
    .from(bookAccount)
    .where(and(eq(bookAccount.institutionId, institutionId), eq(bookAccount.isActive, true)))
    .orderBy(asc(bookAccount.sort), asc(bookAccount.createdAt));
  const names = new Map(accounts.map((a) => [a.key, a.name]));
  return {
    accounts: accountOptions(accounts.filter((a) => !a.byItem)),
    items: (await openItems(q, institutionId)).map((o) => ({
      value: o.item,
      label: `${sideName(o.key, names.get(o.key) ?? o.key, o.who)}, ${o.what} (${formatFils(Math.abs(o.fils))})`,
    })),
  };
}
