// The two prints of the sheets (design README, "Two prints"): print views, not stored documents, and since they carry
// children's names every printing is recorded.
import { and, eq } from "drizzle-orm";
import type { AuthUser } from "@/lib/authz";
import type { By } from "@/lib/books/period";
import { shown, type Show } from "@/lib/books/sheet";
import { today } from "@/lib/db/applications";
import { sheetView } from "@/lib/db/books/dashboard";
import { booksScope, type Started } from "@/lib/db/books/scope";
import { db } from "@/lib/db/client";
import { dayClose, exportLog, institution, userProfile } from "@/lib/db/schema";
import { withActor } from "@/lib/db/with-actor";
import { formatDate } from "@/lib/format";

/** The institution, when the user keeps its books and they have begun. */
async function keptBy(
  user: AuthUser,
  institutionId: string,
  now: string,
): Promise<(Started & { logoPath: string | null }) | null> {
  const of = (await booksScope(user))?.all.find((i) => i.id === institutionId);
  if (!of?.goLive || of.goLive > now) return null;
  const [{ logoPath }] = await db().select({ logoPath: institution.logoPath }).from(institution).where(eq(institution.id, of.id)); // prettier-ignore
  return { ...of, goLive: of.goLive, logoPath };
}
const record = (user: AuthUser, what: string, filters: object, rowCount: number) =>
  withActor(user.id, "export", (tx) => tx.insert(exportLog).values({ actorUserId: user.id, what, filters, rowCount }));

/** What the page prints of a day, month, quarter, term or year; null for whoever does not keep these books. */
export async function printSheet(user: AuthUser, o: { institutionId: string; by: By; on?: string }) {
  const now = today();
  const of = await keptBy(user, o.institutionId, now);
  if (!of) return null;
  const view = await sheetView(user, of, o, now);
  const { by, key, from, to } = view.period;
  const [closed] =
    by === "day"
      ? await db()
          .select({ name: userProfile.fullName, at: dayClose.closedAt })
          .from(dayClose)
          .innerJoin(userProfile, eq(userProfile.userId, dayClose.closedBy))
          .where(and(eq(dayClose.institutionId, of.id), eq(dayClose.day, key)))
      : [];
  await record(user, "accounts_sheet", { institutionId: of.id, by, from, to }, view.listed.length || view.sheet.parts.length); // prettier-ignore
  return { of, ...view, closedBy: closed ?? null };
}

/** A day's transactions as the filter shows them; null for whoever does not keep these books. */
export async function printTransactions(user: AuthUser, o: { institutionId: string; day: string; show?: Show }) {
  const now = today();
  const of = await keptBy(user, o.institutionId, now);
  if (!of) return null;
  const { period, sheet, listed } = await sheetView(user, of, { by: "day", on: o.day }, now);
  const list = shown(listed, o.show);
  await record(user, "accounts_transactions", { institutionId: of.id, day: period.key, show: o.show ?? "all" }, list.rows.length); // prettier-ignore
  return { of, title: `${list.title}, ${formatDate(period.key)}`, closed: sheet.closed, list };
}
