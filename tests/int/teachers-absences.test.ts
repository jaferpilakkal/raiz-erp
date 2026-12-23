import "./setup";
import { and, eq, inArray, isNull, sql } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { SessionUser } from "@/lib/auth";
import type { Role } from "@/lib/authz";
import { db } from "@/lib/db/client";
import {
  emailSend,
  enrolment,
  holiday,
  leaveRequest,
  staffAccess,
  staffLeave,
  studentAbsence,
  unlockEvent,
} from "@/lib/db/schema";
import { absencesOf, absencesOn, absencesStamp, classAbsences } from "@/lib/db/teachers/absences";
import { classPage } from "@/lib/db/teachers/class";
import { classStudent } from "@/lib/db/teachers/student";
import { withActor } from "@/lib/db/with-actor";
import { recordAbsenceInput } from "@/lib/validators/teachers";
import { recordAbsence } from "@/lib/workflows/teachers/absences";
import { cleanBooks, pupil, SUPER, testBooks, yearAt, type TestBooks } from "./books";
import { familyOf } from "./family";
import { broken, code, OFFICER } from "./forms";
import { cleanStaff, dropLogins, teacherAt } from "./staff";
import { authUserFor, rolesFor } from "./users";

// Stage 2 tasks 6.1, 6.3 and 6.5: absences (T9, T7; gaps 5, 7, 15, 18; decisions 6, 12). The session is stubbed and the
// day fixed (the tests also run on a weekend); the actions, workflows and database are real.
const DAY = "2027-10-25"; // a Monday
const session = vi.hoisted(() => ({ user: null as unknown }));
vi.mock("@/lib/auth", () => ({ requireUser: async () => session.user, getUser: async () => session.user }));
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));
vi.mock("@/lib/db/applications", async (real) => ({
  ...(await real<typeof import("@/lib/db/applications")>()),
  today: () => "2027-10-25",
}));
const { recordAbsenceAction, removeAbsencesAction, unlockAbsencesAction } = await import("@/lib/actions/absences");

let a: TestBooks;
let b: TestBooks;
let aisha: string;
let bilal: string;
let theirs: string; // a child of the other institution
let one: string; // Noor's class
let two: string; // Tariq's
let yearId: string;
let noor: { person: string; userId: string };
let tariq: { person: string; userId: string };

async function division(name: string, teacher: string) {
  const [made] = await withActor(SUPER, "test", (tx) =>
    tx.execute<{ id: string }>(sql`
      insert into division (institution_id, academic_year_id, program_id, grade_id, name, capacity, class_teacher_id, class_teacher_since)
      select ${a.id}, ${yearId}, program_id, id, ${name}, 20, ${teacher}, '2027-04-01' from grade
      where institution_id = ${a.id} and name = 'GRADE-7' returning id`),
  );
  return made.id;
}
const place = (enrolmentId: string, divisionId: string) =>
  withActor(SUPER, "test", (tx) =>
    tx.update(enrolment).set({ divisionId, status: "enrolled" }).where(eq(enrolment.id, enrolmentId)),
  );

/** A request for leave as the parent's window will write it (stage 4). */
async function asked(
  enrolmentId: string,
  outcome: "approved" | "rejected" | null,
  from = DAY,
  to = from,
  halfDay = false,
) {
  const [e] = await db().select().from(enrolment).where(eq(enrolment.id, enrolmentId));
  const [made] = await withActor(SUPER, "test", (tx) =>
    tx
      .insert(leaveRequest)
      .values({
        enrolmentId,
        institutionId: e.institutionId,
        academicYearId: e.academicYearId,
        fromDate: from,
        toDate: to,
        halfDay,
        reason: "Family",
        askedBy: SUPER,
        ...(outcome && {
          outcome,
          answeredBy: SUPER,
          answeredAt: new Date(),
          answerReason: outcome === "rejected" ? "No." : null,
        }),
      })
      .returning({ id: leaveRequest.id }),
  );
  return made.id;
}

const familyOfEnrolment = async (id: string) =>
  familyOf((await db().select({ id: enrolment.studentId }).from(enrolment).where(eq(enrolment.id, id)))[0]!.id);

async function wipe() {
  await db().transaction(async (tx) => {
    await tx.execute(sql`set local session_replication_role = replica`); // none of these is ever deleted
    await tx.delete(emailSend).where(inArray(emailSend.enrolmentId, [aisha, bilal]));
    await tx.delete(studentAbsence).where(inArray(studentAbsence.institutionId, [a.id, b.id]));
    await tx.delete(leaveRequest).where(inArray(leaveRequest.institutionId, [a.id, b.id]));
    await tx.delete(holiday).where(inArray(holiday.institutionId, [a.id, b.id]));
    await tx.delete(unlockEvent).where(inArray(unlockEvent.recordId, [aisha, bilal]));
  });
}

beforeAll(async () => {
  [a, b] = [await testBooks("ABA", null), await testBooks("ABB", null)];
  yearId = await yearAt(a.id);
  noor = await teacherAt("Noor Example", a.id);
  tariq = await teacherAt("Tariq Example", a.id);
  one = await division("A", noor.person);
  two = await division("B", tariq.person);
  aisha = await pupil(a.id, "Aisha Example", yearId);
  bilal = await pupil(a.id, "Bilal Example", yearId);
  theirs = await pupil(b.id, "Other Example");
  await place(aisha, one);
  await place(bilal, one);
});
beforeEach(wipe);
afterAll(async () => {
  await wipe();
  await db()
    .delete(staffAccess)
    .where(inArray(staffAccess.institutionId, [a.id, b.id]));
  await dropLogins([noor.userId, tariq.userId]);
  await cleanStaff([a.id, b.id]);
  await cleanBooks([a.id, b.id]);
});

const signIn = (id: string, role: Role, at = a.id) => {
  session.user = { id, ...rolesFor(role, [at]), isActive: true, institutionIds: [at], fullName: "Test", email: null, employmentId: null } satisfies SessionUser; // prettier-ignore
};
const asNoor = () => signIn(noor.userId, "teacher");
const noorUser = () => authUserFor(noor.userId, "teacher", a.id);

const form = (values: Record<string, string>, ids: string[] = []) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(values)) f.set(k, v);
  for (const id of ids) f.append("enrolmentIds", id);
  return f;
};
const record = async (over: Record<string, string> = {}, ids = [aisha], divisionId = one) =>
  code(await recordAbsenceAction(divisionId, undefined, form({ day: DAY, length: "full", reason: "", ...over }, ids)));
/** The workflow itself, for what it says and whom it would mail. */
const direct = (over: object = {}, ids = [aisha]) =>
  recordAbsence(
    noorUser(),
    recordAbsenceInput.parse({ divisionId: one, day: DAY, length: "full", enrolmentIds: ids, ...over }),
  );
const year = async (id = aisha) => absencesOf(id, a.id, DAY);
const rows = () => db().select().from(studentAbsence).where(eq(studentAbsence.institutionId, a.id));
const addHoliday = (institutionId: string, day: string) =>
  withActor(SUPER, "test", async (tx) => {
    const [h] = await tx
      .insert(holiday)
      .values({ institutionId, fromDate: day, toDate: day, name: "Example day" })
      .returning({ id: holiday.id });
    return h.id;
  });

describe("record absence (T9)", () => {
  it("records children of the class, all or none, with no reason as not told", async () => {
    asNoor();
    expect(await record({}, [])).toBe("invalid");
    expect(await record({}, [aisha, theirs])).toBe("not_found");
    expect(await rows()).toEqual([]);
    expect(await record({ length: "half", reason: " Fever " }, [aisha, bilal])).toBe("ok");
    expect((await rows()).map((r) => [r.halfDay, r.reason, r.recordedBy])).toEqual([
      [true, "Fever", noor.userId],
      [true, "Fever", noor.userId],
    ]);
  });

  it("keeps a child withdrawn ahead in the class until the day, and not after it (gap 20)", async () => {
    const leaves = (statusEffectiveDate: string) =>
      withActor(SUPER, "test", (tx) =>
        tx
          .update(enrolment)
          .set({ status: "withdrawn", statusReason: "Moved abroad", statusEffectiveDate })
          .where(eq(enrolment.id, aisha)),
      );
    const listed = async () => (await classPage(one))!.students.some((s) => s.enrolmentId === aisha);
    try {
      await leaves(DAY); // the leaving day itself
      expect(await listed()).toBe(true);
      expect(await classStudent(one, aisha)).not.toBeNull();
      asNoor();
      expect(await record()).toBe("ok");
      expect((await classAbsences(one, a.id, DAY)).get(aisha)).toEqual({ days: 1, today: true });
      await leaves("2027-10-24");
      expect(await listed()).toBe(false);
      expect(await classStudent(one, aisha)).toBeNull();
      expect((await classAbsences(one, a.id, DAY)).has(aisha)).toBe(false);
      expect(await record({ day: "2027-10-22" })).toBe("not_found");
      // back in school, the old date ends nothing
      await place(aisha, one);
      expect(await listed()).toBe(true);
    } finally {
      await place(aisha, one);
    }
  });

  it("refuses a child already recorded that day, by name, and records none of the others", async () => {
    expect((await direct()).ok).toBe(true);
    const again = await direct({}, [bilal, aisha]);
    expect(again).toMatchObject({
      ok: false,
      error: { message: "Aisha Example is already recorded as away on 25 Oct 2027." },
    });
    expect(await rows()).toHaveLength(1);
  });

  it("answers two saves at once with one record and one refusal", async () => {
    const both = await Promise.all([direct(), direct()]);
    expect(both.map(code).sort()).toEqual(["ok", "recorded"]);
    expect(await rows()).toHaveLength(1);
  });

  it("refuses a day to come, one outside the class's year, a weekend and a holiday", async () => {
    await addHoliday(a.id, "2027-10-21");
    for (const [day, why] of [
      ["2027-10-26", "Choose today or an earlier day. A day to come is a leave request."],
      ["2027-03-31", "This day is not in the class’s school year."],
      ["2027-10-23", "This day is a weekend or a holiday."],
      ["2027-10-21", "This day is a weekend or a holiday."],
    ])
      expect(await direct({ day }), day).toMatchObject({ ok: false, error: { message: why } });
    expect(await rows()).toEqual([]);
    expect((await direct({ day: "2027-10-22" })).ok).toBe(true);
  });

  it("is the class teacher's, and the coordinator's only on a day the teacher is away", async () => {
    signIn(tariq.userId, "teacher");
    expect(await record()).toBe("not_found");
    signIn(OFFICER, "academic_coordinator");
    expect(await record()).toBe("not_found");
    const [{ id: employment }] = await db().execute<{ id: string }>(
      sql`select id from staff_employment where staff_id = ${noor.person}`,
    );
    const [leave] = await withActor(SUPER, "test", (tx) =>
      tx
        .insert(staffLeave)
        .values({ employmentId: employment, fromDate: DAY, toDate: DAY, enteredBy: SUPER })
        .returning({ id: staffLeave.id }),
    );
    try {
      signIn(OFFICER, "academic_coordinator", b.id);
      expect(await record()).toBe("not_found");
      signIn(OFFICER, "academic_coordinator");
      expect(await record()).toBe("ok");
      const [{ recordedBy }] = await rows();
      expect(recordedBy).toBe(OFFICER);
    } finally {
      await db().transaction(async (tx) => {
        await tx.execute(sql`set local session_replication_role = replica`);
        await tx.delete(staffLeave).where(eq(staffLeave.id, leave.id));
      });
    }
  });

  it("ties a day of an approved leave to its request", async () => {
    const request = await asked(aisha, "approved", "2027-10-22", "2027-10-26");
    expect((await direct()).ok).toBe(true);
    expect((await rows())[0].requestId).toBe(request);
    expect((await year()).figures).toEqual({ away: 1, approved: 1, without: 0 });
  });

  it("does not count leave for half the day as leave for a whole day away", async () => {
    const request = await asked(aisha, "approved", DAY, DAY, true);
    await asked(bilal, "approved", DAY, DAY, true);
    expect(await direct()).toMatchObject({ ok: true, mail: [{ enrolmentId: aisha, half: false }] });
    expect(await direct({ length: "half" }, [bilal])).toMatchObject({ ok: true, mail: [] });
    expect((await year()).figures).toEqual({ away: 1, approved: 0, without: 1 });
    expect((await year(bilal)).figures).toEqual({ away: 0.5, approved: 0.5, without: 0 });
    expect((await rows()).some((r) => r.requestId === request)).toBe(false);
  });
});

describe("the day's list (T9)", () => {
  const at = (time: string) => new Date(`${DAY}T${time}+04:00`);
  const recordedAt = (enrolmentId: string, time: string) =>
    withActor(SUPER, "test", (tx) =>
      tx
        .update(studentAbsence)
        .set({ recordedAt: at(time) })
        .where(and(eq(studentAbsence.enrolmentId, enrolmentId), isNull(studentAbsence.removedAt))),
    );
  const sent = (enrolmentId: string, time: string, status: "sent" | "failed", to: string) =>
    withActor(SUPER, "test", async (tx) =>
      tx.insert(emailSend).values({
        kind: "absence",
        enrolmentId,
        familyId: await familyOfEnrolment(enrolmentId),
        toAddress: to,
        status,
        error: status === "failed" ? "550" : null,
        sentAt: at(time),
      }),
    );
  const list = async () => (await absencesOn(one, a.id, DAY)).map((r) => [r.name, r.asked, r.mail]);

  it("names who is away, whether leave was asked for, and what became of the mail", async () => {
    await direct({}, [aisha, bilal]);
    await recordedAt(aisha, "08:00");
    await recordedAt(bilal, "08:00");
    expect(await list()).toEqual([
      ["Aisha Example", false, null],
      ["Bilal Example", false, null],
    ]);
    await sent(aisha, "08:20", "failed", "mother@example.com");
    await sent(aisha, "08:20", "sent", "aisha@example.com"); // one address took it
    await sent(bilal, "08:20", "failed", "bilal@example.com");
    await asked(bilal, null);
    expect(await list()).toEqual([
      ["Aisha Example", false, { at: at("08:20"), failed: false }],
      ["Bilal Example", true, { at: at("08:20"), failed: true }],
    ]);
    // removed and recorded again: the mail was about the row that is gone
    await withActor(SUPER, "test", (tx) =>
      tx
        .update(studentAbsence)
        .set({ removedAt: at("08:30"), removedBy: SUPER })
        .where(eq(studentAbsence.enrolmentId, aisha)),
    );
    expect((await list()).map(([name]) => name)).toEqual(["Bilal Example"]);
    await direct();
    await recordedAt(aisha, "08:40");
    expect((await list())[0]).toEqual(["Aisha Example", false, null]);
    expect(await absencesOn(two, a.id, DAY)).toEqual([]);
    await addHoliday(a.id, DAY);
    expect(await list()).toEqual([]);
  });
});

describe("the absence email (decision 12)", () => {
  const mail = async (r: ReturnType<typeof direct>) => {
    const done = await r;
    return done.ok ? done.mail : done.error.code;
  };

  it("goes out for today only, one for each child", async () => {
    expect(await mail(direct({ length: "half" }, [aisha, bilal]))).toEqual(
      expect.arrayContaining([
        { kind: "absence", enrolmentId: aisha, day: DAY, half: true },
        { kind: "absence", enrolmentId: bilal, day: DAY, half: true },
      ]),
    );
    expect(await mail(direct({ day: "2027-10-22" }))).toEqual([]);
  });

  it("is held back while a request for the day waits, and when leave was approved", async () => {
    await asked(aisha, null);
    await asked(bilal, "approved");
    expect(await mail(direct({}, [aisha, bilal]))).toEqual([]);
  });

  it("goes out when the request was rejected or covers other days", async () => {
    await asked(aisha, "rejected");
    await asked(bilal, null, "2027-10-27");
    expect(await mail(direct({}, [aisha, bilal]))).toHaveLength(2);
  });
});

describe("removing a wrong absence, and what counts (gap 15, decision 6)", () => {
  const remove = async (gone: string[], seen?: string, divisionId = one) =>
    code(
      await removeAbsencesAction(
        divisionId,
        aisha,
        form({
          seen: seen ?? absencesStamp((await year()).rows),
          ...Object.fromEntries(gone.map((id) => [`gone.${id}`, "on"])),
        }),
      ),
    );

  it("leaves the figures and stays in the table with who removed it", async () => {
    await direct();
    await direct({ day: "2027-10-22" });
    const [first] = (await year()).rows;
    asNoor();
    expect(await remove([first.id], "old")).toBe("stale");
    expect(await remove([crypto.randomUUID()])).toBe("stale");
    signIn(tariq.userId, "teacher");
    expect(await remove([first.id])).toBe("not_found");
    expect(await remove([first.id], undefined, two)).toBe("not_found");
    expect(code(await unlockAbsencesAction(one, aisha))).toBe("not_found");
    asNoor();
    expect(code(await unlockAbsencesAction(one, aisha))).toBe("ok");
    expect(await remove([first.id])).toBe("ok");
    expect((await year()).figures).toEqual({ away: 1, approved: 0, without: 1 });
    const [kept] = await db().select().from(studentAbsence).where(eq(studentAbsence.id, first.id));
    expect(kept).toMatchObject({ removedBy: noor.userId });
    // the day is free again
    expect((await direct()).ok).toBe(true);
    expect(
      await db().select({ section: unlockEvent.section }).from(unlockEvent).where(eq(unlockEvent.recordId, aisha)),
    ).toEqual([{ section: "absences" }]);
  });

  it("follows the institution's holiday list as it stands when read", async () => {
    await direct();
    await addHoliday(b.id, DAY);
    expect((await year()).figures.away).toBe(1);
    const id = await addHoliday(a.id, DAY);
    expect((await year()).figures.away).toBe(0);
    expect(await rows()).toHaveLength(1);
    await withActor(SUPER, "test", (tx) => tx.update(holiday).set({ removedAt: new Date() }).where(eq(holiday.id, id)));
    expect((await year()).figures.away).toBe(1);
  });
});

describe("what the database keeps (task 6.1)", () => {
  it("holds one live row a day, ties it to the enrolment's institution and never deletes", async () => {
    await direct();
    const [r] = await rows();
    const insert = (over: object) =>
      withActor(SUPER, "test", (tx) =>
        tx.insert(studentAbsence).values({
          enrolmentId: aisha,
          institutionId: a.id,
          academicYearId: r.academicYearId,
          day: DAY,
          recordedBy: SUPER,
          ...over,
        }),
      );
    expect(await broken(insert({}))).toBe("student_absence_live");
    expect(await broken(insert({ day: "2027-10-22", institutionId: b.id }))).toBe("student_absence_enrolment_fk");
    await expect(
      withActor(SUPER, "test", (tx) => tx.delete(studentAbsence).where(eq(studentAbsence.id, r.id))),
    ).rejects.toThrow();
    expect(await rows()).toHaveLength(1);
  });

  it("answers a request once, ties it to the enrolment's institution and never deletes it", async () => {
    const id = await asked(aisha, "approved");
    const [r] = await db().select().from(leaveRequest).where(eq(leaveRequest.id, id));
    const elsewhere = { ...r, id: undefined, institutionId: b.id };
    expect(await broken(withActor(SUPER, "test", (tx) => tx.insert(leaveRequest).values(elsewhere)))).toBe(
      "leave_request_enrolment_fk",
    );
    await expect(
      withActor(SUPER, "test", (tx) =>
        tx
          .update(leaveRequest)
          .set({ outcome: "rejected", answerReason: "No." })
          .where(and(eq(leaveRequest.id, id), isNull(leaveRequest.answerReason))),
      ),
    ).rejects.toThrow();
    await expect(
      withActor(SUPER, "test", (tx) => tx.delete(leaveRequest).where(eq(leaveRequest.id, id))),
    ).rejects.toThrow();
  });
});
