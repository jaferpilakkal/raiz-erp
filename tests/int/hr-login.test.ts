import "./setup";
import { eq, inArray, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { loadAuthUser } from "@/lib/auth/profile";
import { today } from "@/lib/db/applications";
import { db } from "@/lib/db/client";
import { hrStarted, joinList } from "@/lib/db/hr/start";
import { personToStart, staffRecord } from "@/lib/db/hr/staff";
import { bookParty, changeLog, division, hrStart, staffAccess, staffEmployment, staffLeave, staffMember, userProfile } from "@/lib/db/schema"; // prettier-ignore
import { withActor } from "@/lib/db/with-actor";
import { joinInput, startEmploymentInput } from "@/lib/validators/hr";
import type { StaffAccessInput } from "@/lib/validators/masters";
import { cleanBooks, SUPER, testBooks, yearAt, type TestBooks } from "./books";
import { code } from "./forms";
import { cleanStaff, listItem, personOf, testStaff } from "./staff";
import { authUserFor } from "./users";

// M18 task 3: a login and its roles on the staff record, leaving, and the one join (H3, H5, H13; plan decisions 10, 11).
const mails = vi.hoisted(() => [] as string[]);
vi.mock("@/lib/auth/supabase", () => ({
  supabaseAdmin: () => ({
    auth: {
      admin: {
        inviteUserByEmail: async (email: string) => {
          const [had] = await db().execute<{ id: string }>(sql`select id from auth.users where email = ${email}`);
          if (had) return { data: { user: null }, error: { code: "email_exists", message: "registered" } };
          mails.push(email);
          const [u] = await db().execute<{ id: string }>(
            sql`insert into auth.users (id, email, aud, role) values (gen_random_uuid(), ${email}, 'authenticated', 'authenticated') returning id`,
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
const { saveStaffLogin } = await import("@/lib/workflows/hr/login");
const { endLeavers, makeActiveAgain, removeStaff, startEmployment, takeBackLeaving } = await import("@/lib/workflows/hr/leaving"); // prettier-ignore
const { confirmJoin } = await import("@/lib/workflows/hr/start");
const { partyNamed, partyOfStaff } = await import("@/lib/workflows/books/party");
const { inviteStaff } = await import("@/lib/workflows/inviteStaff");
const { saveStaffAccess, saveStaffMembers } = await import("@/lib/workflows/masters");

const RUN = Date.now();
const address = (label: string) => `${label}-${RUN}@example.test`;
const superAdmin = authUserFor(SUPER, "super_admin");
let a: TestBooks;
let b: TestBooks;
let room: string; // a division of this year at a
let room2: string;
let roomThere: string; // and one at b
beforeAll(async () => {
  [a, b] = [await testBooks("HLA", null), await testBooks("HLB", null)];
  const rooms = async (institutionId: string) => {
    const year = await yearAt(institutionId); // the year its pages open on
    const made = await withActor(SUPER, "test", (tx) =>
      tx.execute<{
        id: string;
      }>(sql`insert into division (institution_id, academic_year_id, program_id, grade_id, name, capacity)
      select ${institutionId}, ${year}, g.program_id, g.id, n.name, 20
      from (select * from grade where institution_id = ${institutionId} limit 1) g, (values ('HL'), ('HM')) n(name)
      order by n.name returning id`),
    );
    return made.map((d) => d.id);
  };
  [room, room2] = await rooms(a.id);
  [roomThere] = await rooms(b.id);
});
afterAll(async () => {
  await db().delete(hrStart);
  await db()
    .delete(division)
    .where(inArray(division.institutionId, [a.id, b.id]));
  await cleanStaff([a.id, b.id]);
  await db().execute(sql`delete from auth.users where email like ${`%-${RUN}@example.test`}`);
  await cleanBooks([a.id, b.id]);
});

const DAY = 86_400_000;
const inDays = (n: number) => new Date(Date.parse(today()) + n * DAY).toISOString().slice(0, 10);
const teacher = (institutionId = a.id): StaffAccessInput["grants"][number] => ({ institutionId, role: "teacher" });
const userOf = async (id: string) => (await staffRecord(id))!.member.userId;
const rolesOf = async (userId: string) =>
  (await db().select().from(staffAccess).where(eq(staffAccess.userId, userId))).map((g) => g.role).sort();
/** A person with a login that holds the Teacher role. */
const withLogin = async (label: string, over: object = {}) => {
  const id = await testStaff(a.id, { email: address(label), ...over });
  expect(code(await saveStaffLogin(superAdmin, id, [teacher()]))).toBe("ok");
  return { id, userId: (await userOf(id))! };
};

describe("login and roles on the record", () => {
  it("the first role invites by email; more roles do not; none leaves only My page", async () => {
    const { id, userId } = await withLogin("omar");
    expect(mails.filter((m) => m === address("omar"))).toHaveLength(1);
    expect((await loadAuthUser(userId))?.grants).toEqual([teacher()]);
    const both: StaffAccessInput["grants"] = [teacher(), { institutionId: b.id, role: "accountant" }];
    expect(code(await saveStaffLogin(superAdmin, id, both))).toBe("ok");
    expect(await rolesOf(userId)).toEqual(["accountant", "teacher"]);
    expect(code(await saveStaffLogin(superAdmin, id, []))).toBe("ok");
    expect(await loadAuthUser(userId)).toMatchObject({ grants: [], institutionIds: [], superAdmin: false, employmentId: id }); // prettier-ignore
    expect(code(await saveStaffLogin(superAdmin, id, [teacher()]))).toBe("ok");
    expect((await loadAuthUser(userId))?.grants).toEqual([teacher()]);
    expect(mails.filter((m) => m === address("omar"))).toHaveLength(1);
  });
  it("needs an email that has no login yet, and an admin of the place", async () => {
    const id = await testStaff(a.id);
    expect(code(await saveStaffLogin(superAdmin, id, [teacher()]))).toBe("no_email");
    const admin = authUserFor(SUPER, "institution_admin", a.id);
    expect(code(await saveStaffLogin(admin, id, [teacher(b.id)]))).toBe("no_email");
    const other = await testStaff(a.id, { email: address("rana") });
    expect(code(await saveStaffLogin(admin, other, [teacher(b.id)]))).toBe("forbidden");
    expect(await userOf(other)).toBeNull();
    await db().execute(
      sql`insert into auth.users (id, email, aud, role) values (gen_random_uuid(), ${address("taken")}, 'authenticated', 'authenticated')`,
    );
    const taken = await testStaff(a.id, { email: address("taken") });
    expect(code(await saveStaffLogin(superAdmin, taken, [teacher()]))).toBe("email_in_use");
  });
});

const roomTeacher = async (id = room) =>
  (await db().select().from(division).where(eq(division.id, id)))[0].classTeacherId;

const leaveOn = (id: string, lastDay: string) =>
  removeStaff(SUPER, id, { lastDay, reason: "resigned", to: null, keepsRoles: false });

describe("leaving", () => {
  const leave = leaveOn;
  it("on the last working day the login still works and the leaving can be taken back", async () => {
    const { id, userId } = await withLogin("yusuf");
    expect(code(await leave(id, "2025-01-14"))).toBe("before_joining");
    expect(code(await leave(id, today()))).toBe("ok");
    expect(code(await leave(id, today()))).toBe("leaving");
    expect(await loadAuthUser(userId)).not.toBeNull();
    expect(code(await makeActiveAgain(SUPER, id, { joinedOn: inDays(1) }))).toBe("not_left");
    expect(code(await takeBackLeaving(SUPER, id))).toBe("ok");
    expect((await staffRecord(id))!.member).toMatchObject({ lastDay: null, leavingReason: null, isActive: true });
  });
  it("once it is over, the login, the roles and the class are gone, and the record stays", async () => {
    const { id, userId } = await withLogin("ibrahim");
    const person = await personOf(id);
    await withActor(SUPER, "test", (tx) =>
      tx.update(division).set({ classTeacherId: person }).where(eq(division.id, room)),
    );
    // a last day that is still ahead, then the day passes: refused before the daily run has written anything
    const left = (lastDay: string) =>
      withActor(SUPER, "test", (tx) =>
        tx.update(staffEmployment).set({ lastDay, leavingReason: "resigned" }).where(eq(staffEmployment.id, id)),
      );
    await left(inDays(-1));
    expect(await loadAuthUser(userId)).toBeNull();
    expect(await rolesOf(userId)).toEqual(["teacher"]);
    expect(code(await takeBackLeaving(SUPER, id))).toBe("over");
    expect(code(await makeActiveAgain(SUPER, id, { joinedOn: inDays(-1) }))).toBe("before_leaving");
    const again = await makeActiveAgain(SUPER, id, { joinedOn: inDays(0) });
    expect(code(again)).toBe("ok");
    // a new employment of the same person, on the job and salary they left with; the old one is as it was
    const [back, old] = [(await staffRecord((again as { id: string }).id))!, (await staffRecord(id))!];
    expect(back.member).toMatchObject({ joinedOn: today(), lastDay: null, isActive: true, userId, staffId: person });
    expect(back.member.jobTitleId).toBe(old.member.jobTitleId);
    expect(back.salaries).toMatchObject([{ month: today().slice(0, 7), total: 3100 }]);
    expect(old.member).toMatchObject({ joinedOn: "2025-01-15", lastDay: inDays(-1), isActive: false });
    expect(old.salaries).toMatchObject([{ month: "2025-01", total: 3100 }]);
    expect([await roomTeacher(), await rolesOf(userId)]).toEqual([null, []]); // given again by an admin
    expect(await loadAuthUser(userId)).toMatchObject({ grants: [], employmentId: back.member.id });
    expect(code(await makeActiveAgain(SUPER, id, { joinedOn: inDays(5) }))).toBe("employed");
  });
  it("a last day that is over ends everything at once", async () => {
    const { id, userId } = await withLogin("bilal");
    expect(code(await leave(id, inDays(-1)))).toBe("ok");
    expect(await rolesOf(userId)).toEqual([]);
    expect((await staffRecord(id))!.member).toMatchObject({ isActive: false, userId });
    expect(code(await saveStaffLogin(superAdmin, id, [teacher()]))).toBe("left");
  });
});

describe("a move to the other institution (H5, B2)", () => {
  const moves = (id: string, lastDay: string, over: object = {}) =>
    removeStaff(SUPER, id, { lastDay, reason: "moved", to: b.id, keepsRoles: false, ...over });
  const there = async (id: string) => (await staffRecord(id))!.employments.find((e) => e.institutionId === b.id)!;
  const teaches = (person: string, rooms: string[]) =>
    withActor(SUPER, "test", (tx) =>
      tx.update(division).set({ classTeacherId: person }).where(inArray(division.id, rooms)),
    );

  it("starts the employment there the next day, for its HR to complete, and is taken back until the last day", async () => {
    const { id, userId } = await withLogin("sami");
    expect(code(await moves(id, today(), { to: a.id }))).toBe("no_other");
    expect((await staffRecord(id))!.member.lastDay).toBeNull(); // a refusal leaves nothing behind
    expect(code(await moves(id, today()))).toBe("ok");
    const next = await there(id);
    expect(next).toMatchObject({ joinedOn: inDays(1), lastDay: null, beforeRaiz: false });
    expect((await staffRecord(next.id))!).toMatchObject({ member: { jobTitleId: null, bank: "Example Bank" }, salaries: [] }); // prettier-ignore
    expect(await loadAuthUser(userId)).toMatchObject({ grants: [teacher()], employmentId: id }); // still at work here
    expect(code(await removeStaff(SUPER, next.id, { lastDay: inDays(9), reason: "resigned", to: null, keepsRoles: false }))).toBe("incomplete"); // prettier-ignore
    expect(code(await takeBackLeaving(SUPER, id))).toBe("ok");
    expect(await there(id)).toBeUndefined();
    expect((await staffRecord(id))!.member).toMatchObject({ lastDay: null, leavingReason: null });
    // once its HR has entered more than a job and a salary, the move is not undone from here
    expect(code(await moves(id, today()))).toBe("ok");
    const again = await there(id);
    await withActor(SUPER, "test", (tx) =>
      tx
        .insert(staffLeave)
        .values({ employmentId: again.id, fromDate: inDays(3), toDate: inDays(3), enteredBy: SUPER }),
    );
    expect(code(await takeBackLeaving(SUPER, id))).toBe("started");
    expect((await staffRecord(id))!.member.lastDay).toBe(today());
  });

  it("takes off this institution's roles and class, keeps the login and what they have at the other", async () => {
    const { id, userId } = await withLogin("hamza");
    expect(code(await saveStaffLogin(superAdmin, id, [teacher(), teacher(b.id)]))).toBe("ok");
    await teaches(await personOf(id), [room, roomThere]);
    expect(code(await moves(id, inDays(-1)))).toBe("ok"); // written down the day after
    const next = await there(id);
    expect(await loadAuthUser(userId)).toMatchObject({ grants: [teacher(b.id)], employmentId: next.id });
    expect([await roomTeacher(room), await roomTeacher(roomThere)]).toEqual([null, await personOf(id)]);
    // without a role there either, the login opens My page and nowhere else
    expect(code(await saveStaffLogin(superAdmin, next.id, []))).toBe("ok");
    expect(await loadAuthUser(userId)).toMatchObject({ grants: [], employmentId: next.id });
    expect(code(await makeActiveAgain(SUPER, id, { joinedOn: inDays(30) }))).toBe("employed");
  });

  it("keeps this institution's roles and class when its admin says so, through the daily run too", async () => {
    const { id, userId } = await withLogin("lubna");
    const person = await personOf(id);
    await teaches(person, [room2]);
    expect(code(await moves(id, today(), { keepsRoles: true }))).toBe("ok");
    await endLeavers(inDays(1));
    expect((await staffRecord(id))!.member.isActive).toBe(false);
    expect([await rolesOf(userId), await roomTeacher(room2)]).toEqual([["teacher"], person]);
  });

  it("whoever left is started at the other by its own HR, once the last day is over, with a job of its own", async () => {
    const { id } = await withLogin("huda");
    const person = await personOf(id);
    const item = (kind: "job_title" | "department" | "allowance", name: string) => listItem(b.id, kind, name);
    const input = async (joinedOn: string) =>
      startEmploymentInput.parse({
        institutionId: b.id,
        jobTitleId: await item("job_title", "Office assistant"),
        departmentId: await item("department", "Office"),
        joinedOn,
        basic: "2600",
        allowance: { [await item("allowance", "Housing")]: "1000", [await item("allowance", "Transport")]: "0" },
        expiresOn: { visa: "2029-01-01", passport: "2031-01-01" }, // the passport is not asked here: left out
      });
    const start = async (joinedOn: string) => startEmployment(SUPER, person, await input(joinedOn));
    expect(code(await start(inDays(1)))).toBe("employed");
    // until the last day is over nothing of the person is shown there, and nothing starts (Codex on #296)
    expect(code(await leaveOn(id, today()))).toBe("ok");
    expect(code(await start(inDays(1)))).toBe("employed");
    expect(await personToStart(person)).toBeNull();
    expect(code(await takeBackLeaving(SUPER, id))).toBe("ok");
    expect(code(await leaveOn(id, inDays(-1)))).toBe("ok");
    expect((await personToStart(person))!.member.staffId).toBe(person);
    expect(code(await start(inDays(-1)))).toBe("before_leaving");
    const r = await start(today());
    expect(code(r)).toBe("ok");
    expect(await personToStart(person)).toBeNull();
    const next = (await staffRecord((r as { id: string }).id))!;
    expect(next).toMatchObject({ member: { staffId: person, institutionId: b.id }, salaries: [{ total: 3600 }] });
    expect(next.files.map((f) => f.kind)).toEqual(["visa"]);
    expect(next.employments.map((e) => e.institutionId)).toEqual([b.id, a.id, a.id]);
    expect(code(await startEmployment(SUPER, crypto.randomUUID(), await input(inDays(1))))).toBe("not_found");
    expect(code(await takeBackLeaving(SUPER, id))).toBe("over");
  });
});

describe("the one join", () => {
  it("joins each login and each class teacher's name, and from then on a login needs a record", async () => {
    const login = async (label: string) => {
      const r = await inviteStaff(superAdmin, { email: address(label), fullName: label, superAdmin: false, grants: [teacher()] }); // prettier-ignore
      return (r as { data: { userId: string } }).data.userId;
    };
    const [lina, gone] = [await login("lina"), await login("gone")];
    expect(code(await saveStaffMembers(SUPER, { institutionId: a.id, newMember: { name: "Ms Noor" }, active: {} } as never))).toBe("ok"); // prettier-ignore
    expect(code(await saveStaffMembers(SUPER, { institutionId: a.id, newMember: { name: "Ms Away" }, active: {} } as never))).toBe("ok"); // prettier-ignore
    const called = async (name: string) =>
      (await db().select().from(staffMember).where(eq(staffMember.fullName, name)))[0];
    const [noorName, awayName] = [await called("Ms Noor"), await called("Ms Away")];
    // the books know Ms Noor from their opening list, and Lina by the name of their login
    const [debt, book] = await withActor(SUPER, "test", async (tx) => {
      await tx.update(division).set({ classTeacherId: noorName.id }).where(eq(division.id, room));
      await tx.update(division).set({ classTeacherId: awayName.id }).where(eq(division.id, room2));
      return [await partyNamed(tx, a.id, "ms noor"), await partyOfStaff(tx, b.id, lina)];
    });
    const linaRecord = await testStaff(a.id, { fullName: "Lina Example" });
    const noor = await testStaff(a.id, { fullName: "Noor Example" });
    const [linaPerson, noorPerson] = [await personOf(linaRecord), await personOf(noor)];

    // every other login and name of the test database gets a record too, as the owner's list would
    const list = await joinList();
    expect(list.logins.find((l) => l.userId === lina)).toMatchObject({ email: address("lina"), roles: "Teacher" });
    expect(list.names.find((n) => n.id === noorName.id)).toMatchObject({ divisions: "HL", institutionId: a.id });
    const pairs: Record<string, string> = {};
    for (const l of list.logins)
      pairs[`login.${l.userId}`] =
        l.userId === lina ? linaPerson : l.userId === gone ? "none" : await personOf(await testStaff(a.id, { fullName: l.name })); // prettier-ignore
    for (const n of list.names) pairs[`name.${n.id}`] = n.id === noorName.id ? noorPerson : "none";
    const input = (over: Record<string, string> = {}) => {
      const raw = { login: {}, name: {} } as Record<string, Record<string, object>>;
      for (const [k, to] of Object.entries({ ...pairs, ...over })) {
        const [kind, id] = k.split(".");
        if (to) raw[kind][id] = { to, ok: "on" };
      }
      return joinInput.parse(raw);
    };
    const others = list.names.filter((n) => n.id !== noorName.id).map((n) => n.id);
    const before = list.logins.map((l) => l.userId).filter((u) => u !== lina && u !== gone);

    expect(code(await confirmJoin(SUPER, input({ [`login.${gone}`]: "" })))).toBe("stale");
    expect(code(await confirmJoin(SUPER, input({ [`login.${gone}`]: linaPerson })))).toBe("twice");
    expect(await hrStarted()).toBe(false);
    try {
      expect(code(await confirmJoin(SUPER, input()))).toBe("ok");
      expect(await userOf(linaRecord)).toBe(lina);
      expect((await staffRecord(linaRecord))!.member.email).toBe(address("lina"));
      expect(await loadAuthUser(gone)).toBeNull();
      // the name is gone, with its classes and its book at the record; "none" leaves no class behind (DR-76, DR-58)
      expect([await roomTeacher(), await roomTeacher(room2)]).toEqual([noorPerson, null]);
      const parties = await db()
        .select()
        .from(bookParty)
        .where(inArray(bookParty.id, [debt, book]));
      expect(new Map(parties.map((p) => [p.id, p.staffId]))).toEqual(new Map([[debt, noorPerson], [book, linaPerson]])); // prettier-ignore
      expect(parties.every((p) => p.kind === "staff" && p.name === null && p.isActive)).toBe(true);
      expect(await db().select().from(staffMember).where(eq(staffMember.id, noorName.id))).toEqual([]);
      expect(code(await confirmJoin(SUPER, input()))).toBe("started");

      // from here on the database itself refuses a role for a login without a record
      await expect(
        db().insert(staffAccess).values({ userId: gone, institutionId: a.id, role: "teacher" }),
      ).rejects.toMatchObject({ cause: { message: "staff_access_no_record" } });
      await expect(
        db().update(staffMember).set({ userId: null }).where(eq(staffMember.id, linaPerson)),
      ).rejects.toMatchObject({ cause: { message: "staff_member_has_login" } });
      const save = { userId: gone, superAdmin: false, grants: [teacher()] };
      expect(code(await saveStaffAccess(superAdmin, save as never))).toBe("no_record");
      const invite = { email: address("late"), fullName: "Late", superAdmin: false, grants: [teacher()] };
      expect(code(await inviteStaff(superAdmin, invite as never))).toBe("from_record");
      expect(code(await saveStaffMembers(SUPER, { institutionId: a.id } as never))).toBe("started");
      expect((await loadAuthUser(SUPER))?.superAdmin).toBe(true); // outside the rule
      await withLogin("new"); // the record first, then the role
    } finally {
      // what the list did to the seed's logins and the other tests' names is put back
      await db().delete(hrStart);
      await withActor(SUPER, "cleanup", async (tx) => {
        if (before.length)
          await tx.update(staffMember).set({ userId: null }).where(inArray(staffMember.userId, before));
        if (others.length)
          await tx.update(staffEmployment).set({ isActive: true }).where(inArray(staffEmployment.staffId, others));
      });
    }
    const [log] = await db().select().from(changeLog).where(eq(changeLog.tableName, "hr_start")).limit(1);
    expect(log).toMatchObject({ action: "insert", actorUserId: SUPER });
  });
});

it("a name in Masters and a staff record are not the same list", async () => {
  const id = await testStaff(a.id, { fullName: "Salma Example" });
  expect(code(await saveStaffMembers(SUPER, { institutionId: a.id, name: { [await personOf(id)]: "Changed" }, active: {} } as never))).toBe("ok"); // prettier-ignore
  expect((await staffRecord(id))!.member).toMatchObject({ fullName: "Salma Example", isActive: true });
  expect(await db().select().from(userProfile).where(eq(userProfile.fullName, "Salma Example"))).toEqual([]);
});
