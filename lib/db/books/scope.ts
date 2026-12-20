// The institution an Accounts screen is about: each keeps its own books (plan M17).
import { asc, eq, inArray, sql } from "drizzle-orm";
import { institutionsFor, may, type AuthUser } from "@/lib/authz";
import { db } from "@/lib/db/client";
import { books, institution } from "@/lib/db/schema";

/** The day the institution's books started; null when they have not. */
export const goLiveOf = async (institutionId: string): Promise<string | null> =>
  (await db().select({ goLive: books.goLive }).from(books).where(eq(books.institutionId, institutionId)))[0]?.goLive ??
  null;

/** `?institution=` for all of them together. */
export const ALL = "all";
export type BooksOf = {
  id: string;
  name: string;
  goLive: string | null;
  /** The month the financial year starts in: April until Setup says another. */
  yearMonth: number;
};

/** The institutions whose books the user may use and the one chosen (`?institution=`, else the first); null for nobody's. */
export async function booksScope(user: AuthUser, chosen?: string): Promise<{ all: BooksOf[]; one: BooksOf } | null> {
  if (!may(user, "accounts.use")) return null;
  const ids = institutionsFor(user, "accounts.use");
  const all = await db()
    .select({
      id: institution.id,
      name: institution.name,
      goLive: books.goLive,
      yearMonth: sql<number>`coalesce(${books.yearMonth}, 4)`,
    })
    .from(institution)
    .leftJoin(books, eq(books.institutionId, institution.id))
    .where(ids ? inArray(institution.id, [...ids]) : undefined)
    .orderBy(asc(institution.name));
  return all.length ? { all, one: all.find((i) => i.id === chosen) ?? all[0] } : null;
}

export type Started = BooksOf & { goLive: string };
/** The day the first of these books started. */
export const firstDay = (of: Started[]) => of.map((i) => i.goLive).sort()[0];

/** The same for a report: the super admin may ask for all the books together. `of` is what it is about: none has started when empty. */
export async function reportScope(user: AuthUser, chosen?: string) {
  const scope = await booksScope(user, chosen);
  if (!scope) return null;
  const offered = scope.all.length > 1 && may(user, "accounts.manage");
  const together = offered && chosen === ALL;
  const of = (together ? scope.all : [scope.one]).flatMap((i): Started[] => (i.goLive ? [{ ...i, goLive: i.goLive }] : [])); // prettier-ignore
  return { ...scope, together: offered ? together : undefined, of };
}
