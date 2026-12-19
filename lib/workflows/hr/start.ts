// Once, when HR starts (H13, plan M18 decision 10): every login and class teacher's name of today is joined to its staff
// record, and from then on the database refuses a role for a login without one.
import { eq, sql } from "drizzle-orm";
import type { Tx } from "@/lib/db/client";
import { hrStarted, joinList } from "@/lib/db/hr/start";
import { division, hrStart, staffAccess, staffEmployment, staffMember } from "@/lib/db/schema";
import type { JoinInput } from "@/lib/validators/hr";
import { movePartyTo, nameIsStaff } from "@/lib/workflows/books/party";
import { done, fail, run, type BooksResult } from "@/lib/workflows/books/run";

const CHANGED = fail("stale", "The list has changed since you opened it. Reload the page and check it again.");

const classesTo = (tx: Tx, from: string, to: string | null) =>
  tx.update(division).set({ classTeacherId: to }).where(eq(division.classTeacherId, from));

/** A name turned out to be somebody's record: its classes and its book go there, and the name itself is gone (DR-76). */
async function becomes(tx: Tx, name: string, to: string) {
  await classesTo(tx, name, to);
  await movePartyTo(tx, name, to);
  await tx.delete(staffEmployment).where(eq(staffEmployment.staffId, name));
  await tx.delete(staffMember).where(eq(staffMember.id, name));
}

export function confirmJoin(actorId: string, input: JoinInput): Promise<BooksResult> {
  return run(
    actorId,
    "hr_start",
    async (tx) => {
      // a role given while this runs waits, and then meets the rule this switches on
      await tx.execute(sql`lock table ${staffAccess}, ${staffMember}, ${staffEmployment} in share row exclusive mode`);
      if (await hrStarted(tx)) return fail("started", "This list is confirmed already.");
      const { logins, names, records } = await joinList(tx);
      const taken = new Set(records.flatMap((r) => (r.userId ? [r.id] : [])));
      for (const login of logins) {
        const to = input.login[login.userId]?.to;
        if (!to) return CHANGED;
        const [bare] = await tx // the name the books knew this login by: whoever has a record is not in the list
          .update(staffMember)
          .set({ userId: null })
          .where(eq(staffMember.userId, login.userId))
          .returning({ id: staffMember.id });
        if (to === "none") {
          if (bare) await classesTo(tx, bare.id, null);
          await tx.delete(staffAccess).where(eq(staffAccess.userId, login.userId)); // no role, no login
          continue;
        }
        const record = records.find((r) => r.id === to);
        if (!record) return CHANGED;
        if (taken.has(to)) return fail("twice", `${record.name} is chosen for two logins. One person has one login.`);
        taken.add(to);
        await tx
          .update(staffMember)
          .set({ userId: login.userId, email: record.email ?? login.email?.toLowerCase() })
          .where(eq(staffMember.id, to));
        if (bare) await becomes(tx, bare.id, to);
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
        await nameIsStaff(tx, name.institutionId, name.name, to);
      }
      await tx.insert(hrStart).values({ confirmedBy: actorId });
      return done;
    },
    { staff_member_email: "One of these logins has an email that is on another staff record." },
  );
}
