import "./setup";
import { and, eq, inArray, isNull, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { today } from "@/lib/db/applications";
import { db } from "@/lib/db/client";
import { classesOn, classOfDivision } from "@/lib/db/teachers/classes";
import {
  actingClassTeacher,
  division,
  staffAccess,
  staffEmployment,
  staffLeave,
  staffMember,
  userProfile,
} from "@/lib/db/schema";
import { withActor } from "@/lib/db/with-actor";
import { divisionInput } from "@/lib/validators/divisions";
import { leavingInput } from "@/lib/validators/hr";
import { teacherLeaves } from "@/lib/db/teachers/leave";
import { teacherLeaveInput } from "@/lib/validators/teachers";
import { endClassesOf, removeDivision, saveDivision } from "@/lib/workflows/divisions";
import { removeStaff } from "@/lib/workflows/hr/leaving";
import { removeLeave } from "@/lib/workflows/hr/leave";
import { nameActingTeacher } from "@/lib/workflows/teachers/acting";
import { addTeacherLeave } from "@/lib/workflows/teachers/leave";
import { takeOffList } from "@/lib/workflows/teachers/list";
import { cleanBooks, SUPER, testBooks, yearAt, type TestBooks } from "./books";
import { broken, code, OFFICER } from "./forms";
import { cleanStaff, dropLogins, personOf, testStaff } from "./staff";
import { authUserFor } from "./users";

// Stage 2 task 3.2: the acting class teacher (B9, DR-39), and the reader of who has a class (3.3).
let a: TestBooks;
let b: TestBooks;
let year: string;
let yearB: string;
const logins: string[] = [];
beforeAll(async () => {
  [a, b] = [await testBooks("ACA", null), await testBooks("ACB", null)];
  // a school year that holds today and the days asked about
  year = await yearAt(a.id, { label: "Now", startDate: later(-100), endDate: later(200) });
  yearB = await yearAt(b.id, { label: "Now", startDate: later(-100), endDate: later(200) });
});
afterAll(async () => {
  await db()
    .delete(staffAccess)
    .where(inArray(staffAccess.institutionId, [a.id, b.id]));
  await dropLogins(logins);
  await db().transaction(async (tx) => {
    await tx.execute(sql`set local session_replication_role = replica`); // neither is ever deleted
    await tx.delete(actingClassTeacher).where(inArray(actingClassTeacher.institutionId, [a.id, b.id]));
    await tx.delete(division).where(inArray(division.institutionId, [a.id, b.id]));
  });
  await cleanStaff([a.id, b.id]);
  await cleanBooks([a.id, b.id]);
});

/** A complete staff record (a leave and a leaving need one) with a login that holds the Teacher role there. */
const teacher = async (fullName: string, at = a.id) => {
  const person = await personOf(await testStaff(at, { fullName }));
  const userId = crypto.randomUUID();
  await db().execute(
    sql`insert into auth.users (id, email, aud, role) values (${userId}, ${`${userId}@example.test`}, 'authenticated', 'authenticated')`,
  );
  await withActor(SUPER, "test", async (tx) => {
    await tx.insert(userProfile).values({ userId, fullName });
    await tx.update(staffMember).set({ userId }).where(eq(staffMember.id, person));
    await tx.insert(staffAccess).values({ userId, institutionId: at, role: "teacher" });
  });
  logins.push(userId);
  return person;
};
const current = (person: string) => and(eq(staffEmployment.staffId, person), isNull(staffEmployment.lastDay));
const coordinator = () => authUserFor(OFFICER, "academic_coordinator", a.id);
const DAY = today();
const later = (days: number) => new Date(Date.parse(DAY) + days * 864e5).toISOString().slice(0, 10);

let n = 0;
/** A division of this year at `a` with its class teacher, who is on a long leave from today for ten days. */
async function classOnLeave(at = a.id, atYear = year) {
  const mine = await teacher(`Class Teacher ${++n}`, at);
  const [made] = await withActor(SUPER, "test", (tx) =>
    tx.execute<{ id: string }>(sql`
      insert into division (institution_id, academic_year_id, program_id, grade_id, name, capacity, class_teacher_id, class_teacher_since)
      select ${at}, ${atYear}, program_id, id, ${`AC-${n}`}, 20, ${mine}, ${DAY} from grade where institution_id = ${at} limit 1
      returning id`),
  );
  const leave = await longLeave(mine);
  return { room: made.id, mine, leave };
}
async function longLeave(person: string, over: Partial<typeof staffLeave.$inferInsert> = {}) {
  // the employment they have now: `testStaff` gives everybody an earlier one too
  const [e] = await db().select().from(staffEmployment).where(current(person));
  const [l] = await withActor(SUPER, "test", (tx) =>
    tx
      .insert(staffLeave)
      .values({ employmentId: e.id, fromDate: DAY, toDate: later(10), longLeave: true, ...over })
      .returning({ id: staffLeave.id }),
  );
  return l.id;
}
const name = async (room: string, leaveId: string, staffId: string, actor = coordinator(), institutionId = a.id) =>
  code(await nameActingTeacher(actor, { institutionId, divisionId: room, leaveId, staffId }));
const live = async (room: string) =>
  (
    await db()
      .select({ staffId: actingClassTeacher.staffId })
      .from(actingClassTeacher)
      .where(and(eq(actingClassTeacher.divisionId, room), isNull(actingClassTeacher.endedAt)))
  ).map((r) => r.staffId);
const has = async (room: string, day = DAY) => (await classOfDivision(room, day))?.teacher;

describe("naming an acting teacher (T4)", () => {
  it("a teacher with a class of their own acts for a second one; the next named replaces them", async () => {
    const one = await classOnLeave();
    const two = await classOnLeave();
    expect(await has(one.room)).toBeNull();
    expect((await classOfDivision(one.room, DAY))?.needsActing).toBe(true);
    expect(await name(one.room, one.leave, two.mine)).toBe("ok");
    expect(await classOfDivision(one.room, DAY)).toMatchObject({ teacher: two.mine, acting: true, needsActing: false });
    expect((await classesOn(a.id, DAY)).get(one.room)?.teacher).toBe(two.mine);
    expect(await has(one.room, later(11))).toBe(one.mine); // the day after the leave
    const other = await teacher("Noor Example");
    expect(await name(one.room, one.leave, other)).toBe("ok");
    expect(await live(one.room)).toEqual([other]);
    const rows = await db().select().from(actingClassTeacher).where(eq(actingClassTeacher.divisionId, one.room));
    expect(rows).toHaveLength(2);
    expect(rows.find((r) => r.staffId === two.mine)).toMatchObject({ endedBy: OFFICER, namedBy: OFFICER });
    // ended, never deleted, past the screens too
    const gone = (tx: Parameters<Parameters<typeof withActor>[2]>[0]) =>
      tx.delete(actingClassTeacher).where(eq(actingClassTeacher.divisionId, one.room));
    await expect(withActor(SUPER, "test", gone)).rejects.toThrow();
  });

  it("refuses the other institution's teacher, the class teacher, another leave and another institution's login", async () => {
    const { room, mine, leave } = await classOnLeave();
    const theirs = await teacher("Theirs Example", b.id);
    const here = await teacher("Here Example");
    expect(await name(room, leave, theirs)).toBe("teacher");
    expect(await name(room, leave, mine)).toBe("own_class");
    const second = await classOnLeave();
    expect(await name(room, second.leave, here)).toBe("not_found");
    const short = await longLeave(mine, { longLeave: false, fromDate: later(20), toDate: later(20) });
    expect(await name(room, short, here)).toBe("no_long_leave");
    const stranger = authUserFor(OFFICER, "academic_coordinator", b.id);
    expect(await name(room, leave, here, stranger)).toBe("not_found");
    expect(await name(room, leave, here, coordinator(), b.id)).toBe("not_found");
    expect(await live(room)).toEqual([]);
    // the database ties the division to its own institution
    const wrong = { institutionId: b.id, divisionId: room, leaveId: leave, staffId: here, namedBy: SUPER };
    expect(await broken(withActor(SUPER, "test", (tx) => tx.insert(actingClassTeacher).values(wrong)))).toBe(
      "acting_class_teacher_division_fk",
    );
  });
});

describe("the place ends", () => {
  const acted = async () => {
    const c = await classOnLeave();
    const acting = await teacher(`Acting ${n}`);
    expect(await name(c.room, c.leave, acting)).toBe("ok");
    return { ...c, acting };
  };

  it("when HR removes the leave", async () => {
    const { room, mine, leave } = await acted();
    expect(code(await removeLeave(SUPER, leave))).toBe("ok");
    expect(await live(room)).toEqual([]);
    expect(await has(room)).toBe(mine);
  });

  it("when the acting teacher comes off the list, also with no class of their own", async () => {
    const { room, acting } = await acted();
    expect(code(await takeOffList(coordinator(), { institutionId: a.id, staffId: acting }))).toBe("ok");
    expect(await live(room)).toEqual([]);
    expect((await classOfDivision(room, DAY))?.needsActing).toBe(true);
  });

  it("when the acting teacher leaves", async () => {
    const { room, acting } = await acted();
    const [e] = await db().select().from(staffEmployment).where(current(acting));
    const left = leavingInput.parse({ lastDay: later(-1), reason: "resigned" });
    expect(code(await removeStaff(SUPER, e.id, left))).toBe("ok");
    expect(await live(room)).toEqual([]);
    const [login] = await db()
      .select()
      .from(userProfile)
      .where(eq(userProfile.fullName, `Acting ${n}`));
    expect(await db().select().from(staffAccess).where(eq(staffAccess.userId, login.userId))).toEqual([]);
  });

  it("when the class gets another teacher, or none, or is removed", async () => {
    for (const next of ["another", "none"] as const) {
      const { room } = await acted();
      const classTeacherId = next === "none" ? "" : await teacher("New Example");
      const save = divisionInput.parse({ id: room, name: `AC-${n}`, capacity: "20", classTeacherId });
      expect(code(await saveDivision(SUPER, save))).toBe("ok");
      expect(await live(room), next).toEqual([]);
    }
    const kept = await acted();
    const [d] = await db().select().from(division).where(eq(division.id, kept.room));
    const same = { id: kept.room, name: d.name, capacity: "25", classTeacherId: kept.mine };
    expect(code(await saveDivision(SUPER, divisionInput.parse(same)))).toBe("ok");
    expect(await live(kept.room)).toEqual([kept.acting]); // the same teacher: the place stays
    expect(code(await removeDivision(SUPER, { id: kept.room }))).toBe("ok");
    expect(await live(kept.room)).toEqual([]);
    expect(await classOfDivision(kept.room, DAY)).toBeNull();
  });
});

describe("refusals that keep a place from being named", () => {
  it("a removed or unknown leave is not there; one that is over or outside the school year is refused", async () => {
    const { room, mine, leave } = await classOnLeave();
    const here = await teacher("Refusal Example");
    expect(code(await removeLeave(SUPER, leave))).toBe("ok");
    expect(await name(room, leave, here)).toBe("not_found");
    expect(await name(room, crypto.randomUUID(), here)).toBe("not_found");
    const past = await longLeave(mine, { fromDate: later(-20), toDate: later(-11) });
    expect(await name(room, past, here)).toBe("leave_over");
    const afterTheYear = await longLeave(mine, { fromDate: later(300), toDate: later(310) });
    expect(await name(room, afterTheYear, here)).toBe("leave_over");
    expect(await live(room)).toEqual([]);
  });

  it("is refused when the class teacher no longer holds the Teacher role there", async () => {
    const { room, mine, leave } = await classOnLeave();
    const here = await teacher("Still Here Example");
    const [m] = await db().select().from(staffMember).where(eq(staffMember.id, mine));
    await db().delete(staffAccess).where(eq(staffAccess.userId, m.userId!));
    expect(await name(room, leave, here)).toBe("class_teacher");
    expect(await live(room)).toEqual([]);
  });
});

describe("a person who teaches at both institutions", () => {
  const both = async () => {
    const person = await teacher(`Both ${++n}`);
    const [m] = await db().select().from(staffMember).where(eq(staffMember.id, person));
    await withActor(SUPER, "test", (tx) =>
      tx.insert(staffAccess).values({ userId: m.userId!, institutionId: b.id, role: "teacher" }),
    );
    const one = await classOnLeave();
    const two = await classOnLeave(b.id, yearB);
    expect(await name(one.room, one.leave, person)).toBe("ok");
    const theirs = authUserFor(OFFICER, "academic_coordinator", b.id);
    expect(await name(two.room, two.leave, person, theirs, b.id)).toBe("ok");
    return { person, one, two };
  };

  it("acts at each", async () => {
    const { person, one, two } = await both();
    expect((await classesOn(a.id, DAY)).get(one.room)?.teacher).toBe(person);
    expect((await classesOn(b.id, DAY)).get(two.room)?.teacher).toBe(person);
  });

  it("ending their classes at one, or taking them off its list, keeps the other", async () => {
    for (const way of ["end", "list"] as const) {
      const { person, one, two } = await both();
      if (way === "end") await withActor(SUPER, "test", (tx) => endClassesOf(tx, person, a.id, DAY));
      else expect(code(await takeOffList(coordinator(), { institutionId: a.id, staffId: person }))).toBe("ok");
      expect(await live(one.room), way).toEqual([]);
      expect(await live(two.room), way).toEqual([person]);
    }
  });
});

describe("the class teacher goes", () => {
  it("ends the places of their class, not the acting teacher's own class: off the list or leaving", async () => {
    for (const way of ["list", "leaving"] as const) {
      const { room, mine, leave } = await classOnLeave();
      const acting = await classOnLeave();
      expect(await name(room, leave, acting.mine)).toBe("ok");
      if (way === "list")
        expect(code(await takeOffList(coordinator(), { institutionId: a.id, staffId: mine }))).toBe("ok");
      else {
        const [e] = await db().select().from(staffEmployment).where(current(mine));
        const left = leavingInput.parse({ lastDay: later(-1), reason: "resigned" });
        expect(code(await removeStaff(SUPER, e.id, left))).toBe("ok");
      }
      expect(await live(room), way).toEqual([]);
      const [d] = await db().select().from(division).where(eq(division.id, acting.room));
      expect(d.classTeacherId, way).toBe(acting.mine);
    }
  });
});

describe("who has a class, of somebody who teaches only at the other institution", () => {
  it.each(["the class teacher", "the acting teacher"])("%s: nobody has it, the coordinator does", async (who) => {
    const { room, mine, leave } = await classOnLeave();
    const theirs = await teacher("Elsewhere Example", b.id);
    // past the workflows, which refuse it
    await db().transaction(async (tx) => {
      await tx.execute(sql`select set_config('app.actor_id', ${SUPER}, true)`);
      if (who === "the class teacher")
        await tx.update(division).set({ classTeacherId: theirs }).where(eq(division.id, room));
      else
        await tx
          .insert(actingClassTeacher)
          .values({ institutionId: a.id, divisionId: room, leaveId: leave, staffId: theirs, namedBy: SUPER });
    });
    const read = (await classesOn(a.id, DAY)).get(room);
    expect(read).toMatchObject({ teacher: null, coordinator: true });
    expect(mine).not.toBe(theirs);
  });
});

describe("Add leave (T4)", () => {
  const add = (staffId: string, over: Record<string, string> = {}, who = coordinator()) =>
    addTeacherLeave(who, teacherLeaveInput.parse({ institutionId: a.id, staffId, length: "days", from: DAY, to: later(12), ...over })); // prettier-ignore
  const leavesOf = async (person: string) => {
    const [e] = await db().select().from(staffEmployment).where(current(person));
    return db().select().from(staffLeave).where(eq(staffLeave.employmentId, e.id));
  };
  /** A class teacher with a class this year and no leave yet. */
  const classroom = async () => {
    const c = await classOnLeave();
    expect(code(await removeLeave(SUPER, c.leave))).toBe("ok");
    return c;
  };
  const left = async (person: string) => (await leavesOf(person)).filter((l) => !l.removedAt);

  it("saves the leave and the acting place together", async () => {
    const { room, mine } = await classroom();
    const acting = await teacher("Acting Example");
    expect(code(await add(mine, { long: "on", acting }))).toBe("ok");
    const [leave] = await left(mine);
    expect(leave).toMatchObject({ longLeave: true, fromDate: DAY, toDate: later(12) });
    expect(await live(room)).toEqual([acting]);
    expect(await has(room)).toBe(acting);
  });

  it("saves neither when the acting teacher is refused, or not chosen", async () => {
    const { room, mine } = await classroom();
    const theirs = await teacher("Other Side Example", b.id);
    expect(code(await add(mine, { long: "on", acting: theirs }))).toBe("teacher");
    expect(code(await add(mine, { long: "on", acting: mine }))).toBe("own_class");
    expect(code(await add(mine, { long: "on" }))).toBe("acting_needed");
    expect(await left(mine)).toEqual([]);
    expect(await live(room)).toEqual([]);
  });

  it("asks for nobody for a short leave, a past one, or a teacher without a class", async () => {
    const { mine } = await classroom();
    expect(code(await add(mine, { from: later(20), to: later(27) }))).toBe("ok");
    expect(code(await add(mine, { long: "on", from: later(-40), to: later(-30) }))).toBe("ok");
    expect(code(await add(await teacher("No Class Example"), { long: "on" }))).toBe("ok");
  });

  it("is for this institution's list and its own coordinator", async () => {
    const theirs = await teacher("Theirs Alone Example", b.id);
    expect(code(await add(theirs))).toBe("not_found");
    const mine = await teacher("Mine Example");
    expect(code(await add(mine, {}, authUserFor(OFFICER, "academic_coordinator", b.id)))).toBe("not_found");
    expect(code(await add(mine, {}, authUserFor(OFFICER, "hr", a.id)))).toBe("not_found");
    expect(await left(mine)).toEqual([]);
  });

  it("lists this month's leave and what is still to verify, with half a day as 0.5", async () => {
    const mine = await teacher("Listed Example");
    const half = { length: "half", from: later(0), to: later(0) };
    // a weekend or a holiday counts nothing and is refused: take the next weekday
    let day = 0;
    while ([0, 6].includes(new Date(`${later(day)}T00:00:00Z`).getUTCDay())) day++;
    expect(code(await add(mine, { ...half, from: later(day), to: later(day) }))).toBe("ok");
    await longLeave(mine, { fromDate: later(-75), toDate: later(-75), longLeave: false });
    await longLeave(mine, { fromDate: later(-90), toDate: later(-90), longLeave: false, decision: "unpaid", unpaidFrom: "basic", verifiedBy: SUPER, verifiedAt: new Date() }); // prettier-ignore
    const rows = (await teacherLeaves(a.id, DAY)).filter((l) => l.name === "Listed Example");
    expect(rows.map((l) => [l.from, l.half, l.decision])).toEqual([
      [later(day), true, null],
      [later(-75), false, null],
    ]);
    expect(rows[0].days).toBe(0.5);
  });
});
