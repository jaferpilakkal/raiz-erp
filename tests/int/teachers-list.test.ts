import "./setup";
import { eq, inArray, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { today } from "@/lib/db/applications";
import { db } from "@/lib/db/client";
import { teacherCandidates, teacherList, teacherProfile } from "@/lib/db/teachers/list";
import {
  appraisal,
  changeLog,
  division,
  staffAccess,
  staffEmployment,
  staffFile,
  staffLeave,
  staffMember,
  userProfile,
} from "@/lib/db/schema";
import { withActor } from "@/lib/db/with-actor";
import { addTeacherInput } from "@/lib/validators/teachers";
import { cleanBooks, SUPER, testBooks, yearAt, type TestBooks } from "./books";
import { code } from "./forms";
import { cleanStaff, listItem, personOf, testStaff, type StaffValues } from "./staff";
import { authUserFor } from "./users";

// Stage 2 task 2.2: Add teacher and Take off the list (T2).
const mails = vi.hoisted(() => [] as string[]);
vi.mock("@/lib/auth/supabase", () => ({
  supabaseAdmin: () => ({
    auth: {
      admin: {
        inviteUserByEmail: async (email: string) => {
          const [had] = await db().execute(sql`select 1 from auth.users where email = ${email}`);
          if (had) return { data: { user: null }, error: { code: "email_exists", message: "registered" } };
          mails.push(email);
          const [u] = await db().execute<{ id: string }>(
            sql`insert into auth.users (id, email, aud, role, invited_at) values (gen_random_uuid(), ${email}, 'authenticated', 'authenticated', now()) returning id`,
          );
          return { data: { user: { id: u.id } }, error: null };
        },
        deleteUser: async (id: string) => {
          await db().execute(sql`delete from auth.users where id = ${id}`);
          return { error: null };
        },
      },
    },
  }),
}));
const { addTeacher, takeOffList } = await import("@/lib/workflows/teachers/list");
const { inviteTeacher } = await import("@/lib/workflows/hr/login");

const RUN = Date.now();
const address = (label: string) => `${label}-${RUN}@example.test`;
let a: TestBooks;
let b: TestBooks;
let room: string; // a division of this year at a
beforeAll(async () => {
  [a, b] = [await testBooks("TLA", null), await testBooks("TLB", null)];
  const year = await yearAt(a.id);
  const [made] = await withActor(SUPER, "test", (tx) =>
    tx.execute<{ id: string }>(sql`
      insert into division (institution_id, academic_year_id, program_id, grade_id, name, capacity)
      select ${a.id}, ${year}, program_id, id, 'TL', 20 from grade where institution_id = ${a.id} limit 1
      returning id`),
  );
  room = made.id;
});
afterAll(async () => {
  await db().transaction(async (tx) => {
    await tx.execute(sql`set local session_replication_role = replica`); // a division is removed, never deleted
    await tx.delete(division).where(inArray(division.institutionId, [a.id, b.id]));
  });
  await cleanStaff([a.id, b.id]);
  await db().execute(sql`delete from auth.users where email like ${`%-${RUN}@example.test`}`);
  await cleanBooks([a.id, b.id]);
});

/** An accepted login's Auth row, for the cases that need one without an invitation. */
const login = async (label: string) => {
  const [u] = await db().execute<{ id: string }>(
    sql`insert into auth.users (id, email, aud, role) values (gen_random_uuid(), ${address(label)}, 'authenticated', 'authenticated') returning id`,
  );
  return u.id;
};
const coordinator = () => authUserFor(SUPER, "academic_coordinator", a.id);
const add = (staffId: string, email = "", institutionId = a.id, actor = coordinator()) =>
  addTeacher(actor, addTeacherInput.parse({ institutionId, staffId, email }));
/** A person on the staff list, employed at `a` unless told otherwise; the person's id. */
const person = async (over: Partial<StaffValues> = {}, at = a.id) => personOf(await testStaff(at, over));
const record = async (id: string) => (await db().select().from(staffMember).where(eq(staffMember.id, id)))[0];
const rolesOf = async (id: string) => {
  const { userId } = await record(id);
  if (!userId) return [];
  const rows = await db().select().from(staffAccess).where(eq(staffAccess.userId, userId));
  return rows.map((g) => `${g.institutionId === a.id ? "a" : "b"}:${g.role}`).sort();
};

describe("Add teacher", () => {
  it("invites a person without a login once; a second add changes nothing", async () => {
    const id = await person({ email: address("tariq") });
    expect(code(await add(id, address("tariq").toUpperCase()))).toBe("ok");
    expect(await rolesOf(id)).toEqual(["a:teacher"]);
    expect(code(await add(id))).toBe("ok");
    expect(await rolesOf(id)).toEqual(["a:teacher"]);
    expect(mails.filter((m) => m === address("tariq"))).toHaveLength(1);
  });

  it("refuses an email that is not the record's, and none at all", async () => {
    const known = await person({ email: address("noor") });
    expect(code(await add(known, address("else")))).toBe("other_email");
    expect(code(await add(known))).toBe("no_email");
    expect((await record(known)).userId).toBeNull();
    expect(mails.filter((m) => m === address("noor") || m === address("else"))).toEqual([]);
  });

  it("sends nothing and saves nothing for a record without an email: HR adds it", async () => {
    const id = await person({}, b.id); // the other institution employs them
    expect(await add(id, address("salma"))).toEqual({ ok: false, error: { code: "no_email", message: "Their staff record has no email. Ask HR to add it first." } }); // prettier-ignore
    expect(await record(id)).toMatchObject({ email: null, userId: null });
    expect(mails).not.toContain(address("salma"));
  });

  it("leaves the other roles of a person with a login as they were, under the coordinator's name", async () => {
    const id = await person({ email: address("hana") }, b.id);
    const userId = await login("hana-login");
    await db().insert(userProfile).values({ userId, fullName: "Hana Example" });
    await db().update(staffMember).set({ userId }).where(eq(staffMember.id, id));
    await db().insert(staffAccess).values([
      { userId, institutionId: a.id, role: "accountant" },
      { userId, institutionId: b.id, role: "hr" },
    ]); // prettier-ignore
    const actor = { ...coordinator(), id: await login("coordinator") };
    expect(code(await add(id, "", a.id, actor))).toBe("ok");
    expect(await rolesOf(id)).toEqual(["a:accountant", "a:teacher", "b:hr"]);
    const log = await db().select().from(changeLog).where(eq(changeLog.actorUserId, actor.id));
    expect(log.map((l) => l.tableName)).toEqual(["staff_access"]);
  });

  it("does not list a Super Admin, and does not invite somebody who has a login", async () => {
    const id = await person({ email: address("boss") });
    const userId = await login("boss-login");
    await db().insert(userProfile).values({ userId, fullName: "Boss Example", role: "super_admin" });
    await db().update(staffMember).set({ userId }).where(eq(staffMember.id, id));
    expect(code(await add(id))).toBe("super_admin");
    expect(await rolesOf(id)).toEqual([]);
    const [{ id: employmentId }] = await db().select().from(staffEmployment).where(eq(staffEmployment.staffId, id));
    expect(code(await inviteTeacher(coordinator(), employmentId, a.id, address("boss")))).toBe("has_login");
    expect(code(await inviteTeacher(coordinator(), employmentId, b.id, address("boss")))).toBe("not_found");
    expect(mails).not.toContain(address("boss"));
  });

  it("is the coordinator's own institution alone", async () => {
    const id = await person({ email: address("omar") });
    expect(code(await add(id, address("omar"), b.id))).toBe("not_found");
    expect((await record(id)).userId).toBeNull();
  });

  it("refuses someone who has left, and someone who is not on the staff list", async () => {
    const gone = await person({ joinedOn: "2025-01-15", lastDay: "2025-06-30", leavingReason: "resigned", isActive: false }); // prettier-ignore
    expect(code(await add(gone, address("gone")))).toBe("left");
    expect(code(await add(crypto.randomUUID()))).toBe("not_found");
    expect(mails).not.toContain(address("gone"));
  });
});

describe("Take off the list", () => {
  it("ends the Teacher role there and frees the class; other roles and the login stay", async () => {
    const id = await person({ email: address("yusuf") });
    expect(code(await add(id, address("yusuf")))).toBe("ok");
    const { userId } = await record(id);
    await withActor(SUPER, "test", async (tx) => {
      await tx.insert(staffAccess).values([
        { userId: userId!, institutionId: a.id, role: "accountant" },
        { userId: userId!, institutionId: b.id, role: "teacher" },
      ]);
      await tx.update(division).set({ classTeacherId: id, classTeacherSince: today() }).where(eq(division.id, room));
    });
    expect(code(await takeOffList(coordinator(), { institutionId: b.id, staffId: id }))).toBe("not_found");
    expect(code(await takeOffList(coordinator(), { institutionId: a.id, staffId: id }))).toBe("ok");
    expect(await rolesOf(id)).toEqual(["a:accountant", "b:teacher"]);
    expect((await record(id)).userId).toBe(userId);
    const [d] = await db().select().from(division).where(eq(division.id, room));
    expect([d.classTeacherId, d.classTeacherSince]).toEqual([null, null]);
    expect(code(await takeOffList(coordinator(), { institutionId: a.id, staffId: id }))).toBe("not_found");
  });
});

/** The last Monday to Friday up to today. */
const weekday = () => {
  const d = new Date(`${today()}T00:00:00Z`);
  while ([0, 6].includes(d.getUTCDay())) d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
};

describe("what the pages read", () => {
  it("offers a name, a job title and an employer, and nothing else of the other institution's record", async () => {
    const jobTitleId = await listItem(b.id, "job_title", "Office assistant");
    const id = await person({ fullName: "Picker Example", email: address("picker"), jobTitleId }, b.id);
    const gone = await person({ joinedOn: "2025-01-15", lastDay: "2025-06-30", leavingReason: "resigned", isActive: false }); // prettier-ignore
    const { people, others } = await teacherCandidates(a.id, today());
    const found = people.find((p) => p.id === id)!;
    expect(found).toEqual({ id, name: "Picker Example", jobTitle: "Office assistant", employer: expect.any(String), hasLogin: false }); // prettier-ignore
    expect(others).toContain(found.employer);
    expect(JSON.stringify(people)).not.toContain(address("picker"));
    expect(people.map((p) => p.id)).not.toContain(gone);
    expect(code(await add(id, address("picker")))).toBe("ok");
    expect((await teacherCandidates(a.id, today())).people.map((p) => p.id)).not.toContain(id);
  });

  it("shows the leave of a teacher the other institution employs, and only this coordinator's appraisals", async () => {
    const employmentId = await testStaff(b.id, { fullName: "Profile Example", email: address("profile") });
    const id = await personOf(employmentId);
    expect(code(await add(id, address("profile")))).toBe("ok");
    const month = `${today().slice(0, 7)}-01`;
    const filled = { state: "to_finish" as const, marks: [{ point: "Teaching", mark: 4 }], wentWell: "Well", improve: "More", filledOn: today(), filledBy: SUPER }; // prettier-ignore
    await withActor(SUPER, "test", async (tx) => {
      await tx.update(division).set({ classTeacherId: id, classTeacherSince: today() }).where(eq(division.id, room));
      await tx.insert(staffFile).values({ staffId: id, kind: "emirates_id", number: `784-1996-${RUN % 1e7}-1` });
      await tx.insert(staffLeave).values({ employmentId, fromDate: weekday(), toDate: weekday(), halfDay: true });
      await tx.insert(appraisal).values({ employmentId, fromMonth: month, toMonth: month, startedOn: today(), ...filled }); // prettier-ignore
    });

    const read = () => teacherProfile(coordinator(), a.id, id, today());
    const seen = (await read())!;
    expect(seen.leave!.rows).toEqual([{ from: weekday(), to: weekday(), days: 0.5, decision: null }]);
    expect(seen.leave!.totals).toEqual({ off: 0.5, paid: 0, unpaid: 0, open: 0.5 });
    expect(seen.classes).toEqual([{ label: expect.stringContaining("TL"), since: today() }]);
    expect(seen.appraisals).toMatchObject([{ average: "4.0", byYou: true, opens: true }]);
    expect(Object.keys(seen).sort()).toEqual(["appraisals", "classes", "email", "frees", "id", "jobTitle", "leave", "mobile", "name", "status"]); // prettier-ignore
    for (const secret of ["784-1996", "iban", "AE", "salary", "basic", "1996-06-09"])
      expect(JSON.stringify(seen)).not.toContain(secret);
    const row = (await teacherList(a.id, today())).find((t) => t.id === id)!;
    expect(row).toMatchObject({ daysOff: 0.5, classTeacherOf: seen.classes[0].label });

    // the other institution's coordinator sees nothing of them: not on that list
    const theirs = authUserFor(SUPER, "academic_coordinator", b.id);
    expect(await teacherProfile(theirs, b.id, id, today())).toBeNull();
    expect(await teacherProfile(theirs, a.id, id, today())).toBeNull();
    // HR at the other institution too: the super admin fills their appraisal now, not this coordinator
    const { userId } = await record(id);
    await db().insert(staffAccess).values({ userId: userId!, institutionId: b.id, role: "hr" });
    expect((await read())!.appraisals).toEqual([]);
  });
});

// Stage 2 task 3.5: Active, On long leave, Away today (DR-39).
describe("a teacher's status, from the leave of the day", () => {
  const statusOn = async (id: string, day: string) => {
    const row = (await teacherList(a.id, day)).find((t) => t.id === id)!;
    const profile = (await teacherProfile(coordinator(), a.id, id, day))!;
    expect(profile.status).toBe(row.status);
    return row.status;
  };
  const leave = async (id: string, fromDate: string, toDate: string, longLeave = false) => {
    const [e] = await db().select().from(staffEmployment).where(eq(staffEmployment.staffId, id)).orderBy(sql`joined_on desc`); // prettier-ignore
    await withActor(SUPER, "test", (tx) => tx.insert(staffLeave).values({ employmentId: e.id, fromDate, toDate, longLeave })); // prettier-ignore
  };

  it("a long leave: from its first day to its last", async () => {
    const id = await person({ email: address("long") });
    expect(code(await add(id, address("long")))).toBe("ok");
    await leave(id, "2027-11-01", "2027-11-12", true);
    expect(await statusOn(id, "2027-10-31")).toBe("Active");
    expect(await statusOn(id, "2027-11-01")).toBe("On long leave");
    expect(await statusOn(id, "2027-11-12")).toBe("On long leave");
    expect(await statusOn(id, "2027-11-13")).toBe("Active");
  });

  it("a one-day leave says Away today on its day only", async () => {
    const id = await person({ email: address("oneday") });
    expect(code(await add(id, address("oneday")))).toBe("ok");
    await leave(id, "2027-11-03", "2027-11-03");
    expect(await statusOn(id, "2027-11-02")).toBe("Active");
    expect(await statusOn(id, "2027-11-03")).toBe("Away today");
    expect(await statusOn(id, "2027-11-04")).toBe("Active");
  });
});
