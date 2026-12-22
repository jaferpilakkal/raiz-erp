import "./setup";
import { and, eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { SessionUser } from "@/lib/auth";
import { ROLES, type Role } from "@/lib/authz";
import { db } from "@/lib/db/client";
import {
  actingClassTeacher,
  staffAccess,
  staffEmployment,
  staffLeave,
  staffMember,
  userProfile,
} from "@/lib/db/schema";
import { classAccess, myClasses } from "@/lib/db/teachers/classes";
import { withActor } from "@/lib/db/with-actor";
import { cleanBooks, SUPER, testBooks, yearAt, type TestBooks } from "./books";
import { cleanStaff, dropLogins, personOf, teacherAt, testStaff } from "./staff";
import { authUserFor, rolesFor } from "./users";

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

// Stage 2 task 5.2: how each login has a class on a day (decision 2, gaps 5 and 6). Days are of the year 2027-2028.
describe("a class on a day", () => {
  const USUAL = "2027-09-06";
  const LONG = "2027-10-25"; // within Own's long leave, when Acting acts
  const BACK = "2027-10-30"; // the day after it
  const FULL = "2027-11-01";
  const HALF = "2027-11-02";
  const ALONE = "2027-11-09"; // Alone's long leave, nobody acting
  const OUTSIDE = ["2027-03-31", "2028-04-01"];

  type Teacher = { person: string; userId: string };
  let own: Teacher; // class "own", on long leave
  let actor: Teacher; // class "actor", and acts for Own
  let away: Teacher; // class "away", a full day and a half day off
  let alone: Teacher; // class "alone", long leave
  let other: Teacher; // at the second institution
  const rooms = {} as Record<"own" | "actor" | "away" | "alone" | "none" | "removed" | "other", string>;

  async function room(at: TestBooks, name: string, teacher?: Teacher, removed = false) {
    const year = await yearAt(at.id);
    const [d] = await withActor(SUPER, "test", (tx) =>
      tx.execute<{ id: string }>(sql`
        insert into division (institution_id, academic_year_id, program_id, grade_id, name, capacity,
          class_teacher_id, class_teacher_since, removed_at, removed_by)
        select ${at.id}, ${year}, program_id, id, ${name}, 20, ${teacher?.person ?? null},
          ${teacher ? "2027-04-01" : null}, ${removed ? sql`now()` : null}, ${removed ? SUPER : null}
        from grade where institution_id = ${at.id} and name = 'GRADE-3' returning id`),
    );
    return d!.id;
  }
  const leave = async (t: Teacher, fromDate: string, toDate: string, over: object = {}) => {
    const [job] = await db()
      .select({ id: staffEmployment.id })
      .from(staffEmployment)
      .where(eq(staffEmployment.staffId, t.person));
    const [made] = await withActor(SUPER, "test", (tx) =>
      tx
        .insert(staffLeave)
        .values({ employmentId: job!.id, fromDate, toDate, ...over })
        .returning({ id: staffLeave.id }),
    );
    return made!.id;
  };
  beforeAll(async () => {
    own = await teacherAt("Own Example", a.id);
    actor = await teacherAt("Actor Example", a.id);
    away = await teacherAt("Away Example", a.id);
    alone = await teacherAt("Alone Example", a.id);
    other = await teacherAt("Other Example", b.id);
    logins.push(own.userId, actor.userId, away.userId, alone.userId, other.userId);
    rooms.own = await room(a, "Own", own);
    rooms.actor = await room(a, "Actor", actor);
    rooms.away = await room(a, "Away", away);
    rooms.alone = await room(a, "Alone", alone);
    rooms.none = await room(a, "None");
    rooms.removed = await room(a, "Removed", undefined, true);
    rooms.other = await room(b, "Other", other);
    const long = await leave(own, "2027-10-18", "2027-10-29", { longLeave: true });
    await withActor(SUPER, "test", (tx) =>
      tx.insert(actingClassTeacher).values({
        institutionId: a.id,
        divisionId: rooms.own,
        staffId: actor.person,
        leaveId: long,
        namedBy: SUPER,
      }),
    );
    await leave(away, FULL, FULL);
    await leave(away, HALF, HALF, { halfDay: true });
    await leave(alone, "2027-11-08", "2027-11-12", { longLeave: true });
  });

  const teacher = (t: Teacher, at = a.id) => authUserFor(t.userId, "teacher", at);
  const holder = (role: Role, at = a.id) => authUserFor(crypto.randomUUID(), role, at);
  const how = async (user: ReturnType<typeof holder>, divisionId: string, day: string) =>
    (await classAccess(user, divisionId, day))?.as ?? null;
  const mine = async (t: Teacher, day: string) => (await myClasses(teacher(t), day)).map((c) => c.id);

  it("the class teacher has their class, and every other address answers the same", async () => {
    expect(await classAccess(teacher(own), rooms.own, USUAL)).toEqual({
      divisionId: rooms.own,
      institutionId: a.id,
      as: "teacher",
    });
    expect(await myClasses(teacher(own), USUAL)).toEqual([{ id: rooms.own, label: "Grade 3 Own" }]);
    for (const id of [rooms.actor, rooms.none, rooms.removed, rooms.other, crypto.randomUUID()])
      expect(await classAccess(teacher(own), id, USUAL)).toBeNull();
  });

  it("a teacher on long leave is refused, and has the class back the day after", async () => {
    expect(await how(teacher(own), rooms.own, LONG)).toBeNull();
    expect(await mine(own, LONG)).toEqual([]);
    expect(await how(teacher(own), rooms.own, BACK)).toBe("teacher");
    expect(await mine(own, BACK)).toEqual([rooms.own]);
  });

  it("an acting teacher has both classes during the leave, their own first, and one after", async () => {
    expect(await how(teacher(actor), rooms.own, LONG)).toBe("teacher");
    expect(await how(teacher(actor), rooms.actor, LONG)).toBe("teacher");
    expect(await mine(actor, LONG)).toEqual([rooms.actor, rooms.own]);
    expect(await how(teacher(actor), rooms.own, BACK)).toBeNull();
    expect(await mine(actor, BACK)).toEqual([rooms.actor]);
  });

  const cover: [keyof typeof rooms, string, string | null][] = [
    ["none", USUAL, "cover"], // no teacher
    ["alone", ALONE, "cover"], // long leave, nobody acting
    ["away", FULL, "cover"], // away the full day
    ["away", HALF, null],
    ["own", USUAL, null],
    ["own", LONG, null], // somebody acts
  ];
  it.each(["academic_coordinator", "institution_admin"] as const)("%s covers only where nobody is there", async (r) => {
    for (const [name, day, expected] of cover)
      expect([name, day, await how(holder(r), rooms[name], day)]).toEqual([name, day, expected]);
    expect(await how(holder(r), rooms.removed, USUAL)).toBeNull();
    expect(await how(holder(r), rooms.other, USUAL)).toBeNull();
    expect(await how(holder(r, b.id), rooms.none, USUAL)).toBeNull();
  });

  it("a super admin teaches nothing and may cover; other roles have no class", async () => {
    for (const [name, day, expected] of cover)
      expect([name, day, await how(holder("super_admin"), rooms[name], day)]).toEqual([name, day, expected]);
    for (const role of ["admission_officer", "accountant", "hr"] as const) {
      expect(await how(holder(role), rooms.none, USUAL)).toBeNull();
      expect(await how(holder(role), rooms.own, USUAL)).toBeNull();
    }
  });

  it("outside the school year nobody has a class", async () => {
    for (const day of OUTSIDE) {
      expect(await how(teacher(own), rooms.own, day)).toBeNull();
      expect(await mine(own, day)).toEqual([]);
      expect(await how(holder("academic_coordinator"), rooms.none, day)).toBeNull();
      expect(await how(holder("super_admin"), rooms.none, day)).toBeNull();
    }
  });

  it("an inactive login has none", async () => {
    const off = { ...teacher(own), isActive: false };
    expect(await how(off, rooms.own, USUAL)).toBeNull();
    expect(await myClasses(off, USUAL)).toEqual([]);
    expect(await how({ ...holder("super_admin"), isActive: false }, rooms.none, USUAL)).toBeNull();
  });
});
