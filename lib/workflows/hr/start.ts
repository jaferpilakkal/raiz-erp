// Once, when HR starts (H13, plan M18 decision 10): every login and class teacher's name of today is joined to its staff
// record, and from then on the database refuses a role for a login without one. A login still without one after that is
// linked to its record whenever there is one.
import { eq, sql } from "drizzle-orm";
import { today } from "@/lib/db/applications";
import type { Tx } from "@/lib/db/client";
import { hrStarted, joinList } from "@/lib/db/hr/start";
import { division, hrStart, staffAccess, staffEmployment, staffMember, userProfile } from "@/lib/db/schema";
import type { JoinInput, LinkInput } from "@/lib/validators/hr";
import { movePartyTo } from "@/lib/workflows/books/party";
import { done, fail, run, type BooksResult, type Refusal } from "@/lib/workflows/books/run";
import { endActing, moveActing } from "@/lib/workflows/teachers/acting";
import { moveRemarks } from "@/lib/workflows/teachers/remarks";

const CHANGED = fail("stale", "The list has changed since you opened it. Reload the page and check it again.");

async function classesTo(tx: Tx, from: string, to: string | null) {
  const moved = await tx
    .update(division)
    .set({ classTeacherId: to, ...(to === null && { classTeacherSince: null }) })
    .where(eq(division.classTeacherId, from))
    .returning({ id: division.id });
  if (to === null) await endActing(tx, { divisionIds: moved.map((d) => d.id) });
}

/**
 * A name turned out to be somebody's record: its classes, its book, its acting places and its remarks go there, and the
 * name itself is gone (DR-76).
 */
async function becomes(tx: Tx, name: string, to: string) {
  await classesTo(tx, name, to);
  await movePartyTo(tx, name, to);
  await moveActing(tx, name, to);
  await moveRemarks(tx, name, to);
  await tx.delete(staffEmployment).where(eq(staffEmployment.staffId, name));
  await tx.delete(staffMember).where(eq(staffMember.id, name));
}

/** A role given while this runs waits, and then meets the rule as it stands after it. */
const lockLogins = (tx: Tx) =>
  tx.execute(sql`lock table ${staffAccess}, ${staffMember}, ${staffEmployment} in share row exclusive mode`);

/** The name the books knew a login by lets it go: whoever has a record is not in the list. */
const release = async (tx: Tx, userId: string) =>
  (
    await tx
      .update(staffMember)
      .set({ userId: null })
      .where(eq(staffMember.userId, userId))
      .returning({ id: staffMember.id })
  )[0];

type List = Awaited<ReturnType<typeof joinList>>;
/** A login becomes the person's: the record names it, and both go by the email they sign in with today (DR-19). */
async function joinTo(
  tx: Tx,
  login: List["logins"][number],
  to: string,
  records: List["records"],
  taken: Set<string>,
): Promise<Refusal | null> {
  const record = records.find((r) => r.id === to);
  if (!record) return CHANGED;
  if (taken.has(to)) return fail("twice", `${record.name} is chosen for two logins. One person has one login.`);
  taken.add(to);
  const bare = await release(tx, login.userId);
  await tx
    .update(staffMember)
    .set({ userId: login.userId, email: login.email?.toLowerCase() ?? record.email })
    .where(eq(staffMember.id, to));
  await tx.update(userProfile).set({ fullName: record.name }).where(eq(userProfile.userId, login.userId));
  if (bare) await becomes(tx, bare.id, to);
  return null;
}
const withLogins = (records: List["records"]) => new Set(records.flatMap((r) => (r.userId ? [r.id] : [])));
const TAKEN = { staff_member_email: "One of these logins has an email that is on another staff record." };

/** After the start (H13, the plan's gap 7): a login that is still nobody's goes to the record of its person. */
export function linkLogins(actorId: string, { login: chosen }: LinkInput): Promise<BooksResult> {
  return run(
    actorId,
    "hr_start",
    async (tx) => {
      await lockLogins(tx);
      if (!(await hrStarted(tx))) return CHANGED;
      const { logins, records } = await joinList(tx);
      const taken = withLogins(records);
      for (const [userId, { to }] of Object.entries(chosen)) {
        if (!to) continue;
        const login = logins.find((l) => l.userId === userId);
        const refused = login ? await joinTo(tx, login, to, records, taken) : CHANGED;
        if (refused) return refused;
      }
      return done;
    },
    TAKEN,
  );
}

export function confirmJoin(actorId: string, input: JoinInput): Promise<BooksResult> {
  return run(
    actorId,
    "hr_start",
    async (tx) => {
      await lockLogins(tx);
      if (await hrStarted(tx)) return fail("started", "This list is confirmed already.");
      const { logins, names, records } = await joinList(tx);
      const taken = withLogins(records);
      for (const login of logins) {
        const to = input.login[login.userId]?.to;
        if (!to) return CHANGED;
        if (to === "none") {
          const bare = await release(tx, login.userId);
          if (bare) {
            await classesTo(tx, bare.id, null);
            await endActing(tx, { staffId: bare.id, institutionId: null, day: today() });
          }
          await tx.delete(staffAccess).where(eq(staffAccess.userId, login.userId)); // nobody's: the login ends
          continue;
        }
        const refused = await joinTo(tx, login, to, records, taken);
        if (refused) return refused;
      }
      for (const name of names) {
        const to = input.name[name.id]?.to;
        if (!to) return CHANGED;
        if (to === "none") {
          await classesTo(tx, name.id, null);
          await tx.update(staffEmployment).set({ isActive: false }).where(eq(staffEmployment.staffId, name.id));
          continue;
        }
        if (!records.some((r) => r.id === to && r.institutionId === name.institutionId)) return CHANGED;
        await becomes(tx, name.id, to);
      }
      await tx.insert(hrStart).values({ confirmedBy: actorId });
      return done;
    },
    TAKEN,
  );
}
