import "./setup";
import { and, eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { SessionUser } from "@/lib/auth";
import { ROLES, type Role } from "@/lib/authz";
import { db } from "@/lib/db/client";
import { staffAccess, staffMember, userProfile } from "@/lib/db/schema";
import { withActor } from "@/lib/db/with-actor";
import { cleanBooks, SUPER, testBooks, type TestBooks } from "./books";
import { cleanStaff, dropLogins, personOf, testStaff } from "./staff";
import { rolesFor } from "./users";

// Stage 2 task 2.1: what a crafted request reaches, by role and institution. Later tasks add their actions.
const session = vi.hoisted(() => ({ user: null as unknown }));
vi.mock("@/lib/auth", () => ({ requireUser: async () => session.user }));
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));
const { addTeacherAction, takeOffListAction } = await import("@/lib/actions/teachers");

const as = (role: Role, institutionId: string): SessionUser => ({
  id: role === "super_admin" ? "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa" : "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
  ...rolesFor(role, [institutionId]),
  isActive: true,
  institutionIds: [institutionId],
  fullName: "Test",
  email: null,
  employmentId: null,
});
const MAY: readonly Role[] = ["super_admin", "academic_coordinator", "institution_admin"];

let a: TestBooks; // two institutions of this test's own
let b: TestBooks;
const logins: string[] = [];
let both: { person: string; userId: string };
let there: { person: string; userId: string }; // teaches at the second alone
/** A person on the staff list whose login holds the Teacher role at the institutions; the first employs them. */
async function onTheList(fullName: string, ...institutionIds: string[]) {
  const userId = crypto.randomUUID();
  logins.push(userId);
  await db().execute(
    sql`insert into auth.users (id, email, aud, role) values (${userId}, ${`${userId}@example.test`}, 'authenticated', 'authenticated')`,
  );
  const person = await personOf(await testStaff(institutionIds[0], { fullName }));
  await withActor(SUPER, "test", async (tx) => {
    await tx.insert(userProfile).values({ userId, fullName });
    await tx.update(staffMember).set({ userId }).where(eq(staffMember.id, person));
    for (const institutionId of institutionIds)
      await tx.insert(staffAccess).values({ userId, institutionId, role: "teacher" });
  });
  return { person, userId };
}
beforeAll(async () => {
  [a, b] = [await testBooks("TRA", null), await testBooks("TRB", null)];
  both = await onTheList("Rights Both Example", a.id, b.id);
  there = await onTheList("Rights There Example", b.id);
});
afterAll(async () => {
  await dropLogins(logins);
  await cleanStaff([a.id, b.id]);
  await cleanBooks([a.id, b.id]);
});

const teachesThere = async (userId: string, institutionId: string) =>
  (
    await db()
      .select()
      .from(staffAccess)
      .where(and(eq(staffAccess.userId, userId), eq(staffAccess.institutionId, institutionId)))
  ).length;

describe("the teachers list", () => {
  it.each(ROLES)("%s: only its own institution, and only with teachers.manage", async (role) => {
    for (const mine of [a.id, b.id]) {
      for (const target of [a.id, b.id]) {
        session.user = as(role, mine);
        const allowed = MAY.includes(role) && (role === "super_admin" || mine === target);
        const unknown = await takeOffListAction(target, crypto.randomUUID());
        expect(unknown).toMatchObject({ ok: false, error: { code: "not_found" } });

        // a second add changes nothing, so it can be asked again and again
        const form = new FormData();
        form.set("staffId", both.person);
        const added = await addTeacherAction(target, undefined, form);
        expect([mine, target, added.ok]).toEqual([mine, target, allowed]);
        if (!allowed) expect(added).toEqual(unknown);

        const off = await takeOffListAction(target, both.person);
        expect([mine, target, off.ok]).toEqual([mine, target, allowed]);
        if (!allowed) expect(off).toEqual(unknown);
        expect(await teachesThere(both.userId, target)).toBe(allowed ? 0 : 1);
        if (allowed) await db().insert(staffAccess).values({ userId: both.userId, institutionId: target, role: "teacher" }); // prettier-ignore
      }
    }
  });

  it("answers a teacher of the other institution and a malformed institution like an unknown one", async () => {
    session.user = as("academic_coordinator", a.id);
    const unknown = await takeOffListAction(a.id, crypto.randomUUID());
    expect(await takeOffListAction(a.id, there.person)).toEqual(unknown);
    expect(await takeOffListAction("nope", there.person)).toEqual(unknown);
    expect(await teachesThere(there.userId, b.id)).toBe(1);
  });
});
