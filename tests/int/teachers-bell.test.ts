import "./setup";
import { and, eq, inArray, isNull, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { bell } from "@/lib/db/bell";
import { today } from "@/lib/db/applications";
import { db } from "@/lib/db/client";
import {
  circular,
  division,
  enrolment,
  feeChangeNote,
  leaveRequest,
  staffAccess,
  staffEmployment,
  staffLeave,
  staffMember,
  studentAbsence,
} from "@/lib/db/schema";
import { withActor } from "@/lib/db/with-actor";
import { addRemarkInput, askLeaveInput, postCircularInput } from "@/lib/validators/teachers";
import { postCircular, readCircular, withdrawCircular } from "@/lib/workflows/teachers/circulars";
import { addRemark } from "@/lib/workflows/teachers/remarks";
import { answerRequest, askLeave } from "@/lib/workflows/teachers/requests";
import { cleanBooks, pupil, SUPER, testBooks, yearAt, type TestBooks } from "./books";
import { code, OFFICER } from "./forms";
import { cleanStaff, dropLogins, teacherAt } from "./staff";
import { authUserFor } from "./users";

// Stage 2 task 9.3: the teachers' items of the bell, each reader their own.
const later = (days: number) => new Date(Date.parse(today()) + days * 864e5).toISOString().slice(0, 10);
let a: TestBooks;
let b: TestBooks;
const years: Record<string, string> = {};
let noor: { person: string; userId: string };
let tariq: { person: string; userId: string };
let room: string; // Noor's class

beforeAll(async () => {
  [a, b] = [await testBooks("BLA", null), await testBooks("BLB", null)];
  for (const at of [a.id, b.id]) years[at] = await yearAt(at, { label: "Now", startDate: later(-100), endDate: later(200) }); // prettier-ignore
  noor = await teacherAt("Noor Example", a.id);
  tariq = await teacherAt("Tariq Example", b.id);
  room = await makeRoom(a.id, "BL-A", noor.person);
  await makeRoom(a.id, "BL-EMPTY", null);
  await makeRoom(b.id, "BL-B", tariq.person);
  await makeRoom(b.id, "BL-NONE", null);
});
afterAll(async () => {
  await db()
    .delete(staffAccess)
    .where(inArray(staffAccess.institutionId, [a.id, b.id]));
  await dropLogins([noor.userId, tariq.userId]);
  await db().transaction(async (tx) => {
    await tx.execute(sql`set local session_replication_role = replica`); // none of these is ever deleted
    await tx.delete(circular).where(inArray(circular.institutionId, [a.id, b.id]));
    await tx.delete(studentAbsence).where(eq(studentAbsence.institutionId, a.id));
    await tx.delete(leaveRequest).where(eq(leaveRequest.institutionId, a.id));
    const mine = tx.select({ id: enrolment.id }).from(enrolment).where(eq(enrolment.institutionId, a.id));
    await tx.delete(feeChangeNote).where(inArray(feeChangeNote.enrolmentId, mine));
  });
  await cleanStaff([a.id, b.id]);
  await cleanBooks([a.id, b.id]);
});

async function makeRoom(at: string, name: string, teacher: string | null) {
  const [made] = await withActor(SUPER, "test", (tx) =>
    tx.execute<{ id: string }>(sql`
      insert into division (institution_id, academic_year_id, program_id, grade_id, name, capacity, class_teacher_id, class_teacher_since)
      select ${at}, ${years[at]}, program_id, id, ${name}, 20, ${teacher}, ${teacher && today()} from grade
      where institution_id = ${at} and name = 'GRADE-7' returning id`),
  );
  return made!.id;
}

const coordinator = (at: string, id = crypto.randomUUID()) => authUserFor(id, "academic_coordinator", at);
const teacher = (t: { userId: string }, at: string) => authUserFor(t.userId, "teacher", at);
const jobOf = async (userId: string) =>
  (
    await db()
      .select({ id: staffEmployment.id })
      .from(staffEmployment)
      .innerJoin(staffMember, eq(staffMember.id, staffEmployment.staffId))
      .where(eq(staffMember.userId, userId))
  )[0]?.id ?? null;
/** The reader's items about these two institutions' things, as their words; other files' rows are in the database too. */
const rings = async (user: ReturnType<typeof coordinator>, inDays = 0) =>
  (await bell({ ...user, employmentId: await jobOf(user.id) }, new Date(Date.now() + inDays * 864e5)))
    .filter((i) => !i.key.startsWith("fill:"))
    .map((i) => i.text)
    .sort();

describe("the teachers' items of the bell", () => {
  it("each reader gets their own, never the other institution's", async () => {
    const [one, two] = [await rings(coordinator(a.id)), await rings(coordinator(b.id))];
    expect(one).toEqual([expect.stringMatching(/^No teacher: .+BL-EMPTY has no class teacher$/)]);
    expect(two).toEqual([expect.stringMatching(/^No teacher: .+BL-NONE has no class teacher$/)]);
    expect(await rings(teacher(noor, a.id))).toEqual([]);
  });

  it("a request rings for the class teacher until it is answered; a remark for that teacher only; a circular for those who teach there, until withdrawn", async () => {
    const child = await pupil(a.id, "Bell Example", years[a.id]);
    await withActor(SUPER, "test", (tx) =>
      tx.update(enrolment).set({ divisionId: room, status: "enrolled" }).where(eq(enrolment.id, child)),
    );
    const ask = askLeaveInput.parse({
      enrolmentId: child,
      length: "days",
      from: today(),
      to: later(7),
      reason: "Trip",
    });
    expect(code(await askLeave(SUPER, ask, null))).toBe("ok");
    const office = coordinator(a.id, OFFICER);
    const remark = addRemarkInput.parse({ institutionId: a.id, staffId: noor.person, kind: "appreciation", text: "Well done" }); // prettier-ignore
    expect(code(await addRemark(office, remark, null))).toBe("ok");
    const post = postCircularInput.parse({ institutionId: a.id, readers: "teachers", title: "Staff meeting", text: "At 3" }); // prettier-ignore
    expect(code(await postCircular(office, post, null))).toBe("ok");

    const request = expect.stringMatching(/^Leave request of Bell Example, .+BL-A$/);
    expect(await rings(teacher(noor, a.id))).toEqual(["An appreciation about you", "Circular: Staff meeting", request]);
    expect(await rings(teacher(tariq, b.id))).toEqual([]);
    // the class has its teacher, so the coordinator is not asked
    expect(await rings(office)).toEqual([expect.stringMatching(/^No teacher: /)]);

    // 61 days on, what happened has gone and what waits has not
    expect(await rings(teacher(noor, a.id), 61)).toEqual([request]);

    const [c] = await db().select().from(circular).where(eq(circular.institutionId, a.id));
    // opened from My page, it is no longer counted; it stays in the list
    expect(code(await readCircular(teacher(noor, a.id), c!.id))).toBe("ok");
    const seen = await bell({ ...teacher(noor, a.id), employmentId: await jobOf(noor.userId) });
    expect(seen.filter((i) => !i.fresh).map((i) => i.key)).toEqual([`circular:${c!.id}`]);
    expect(code(await withdrawCircular(office, { circularId: c!.id }))).toBe("ok");
    const [r] = await db().select().from(leaveRequest).where(eq(leaveRequest.enrolmentId, child));
    expect(code(await answerRequest(teacher(noor, a.id), { requestId: r!.id, answer: "approve" }))).toBe("ok");
    expect(await rings(teacher(noor, a.id))).toEqual(["An appreciation about you"]);
  });

  it("a waiting request of a class without a teacher goes to the coordinator", async () => {
    await withActor(SUPER, "test", (tx) =>
      tx.update(division).set({ classTeacherId: null, classTeacherSince: null }).where(eq(division.id, room)),
    );
    const child = await pupil(a.id, "Waiting Example", years[a.id]);
    await withActor(SUPER, "test", (tx) =>
      tx.update(enrolment).set({ divisionId: room, status: "enrolled" }).where(eq(enrolment.id, child)),
    );
    const ask = askLeaveInput.parse({
      enrolmentId: child,
      length: "days",
      from: today(),
      to: later(7),
      reason: "Trip",
    });
    expect(code(await askLeave(SUPER, ask, null))).toBe("ok");
    expect(await rings(coordinator(a.id))).toContainEqual(
      expect.stringMatching(/^To answer: Leave request for .+BL-A, which has no class teacher$/),
    );
    expect(await rings(teacher(noor, a.id))).toEqual(["An appreciation about you"]);
    expect((await rings(coordinator(b.id))).join()).not.toContain("BL-A");
  });

  it("a request asked before somebody got the class is new to them, and once for who teaches it and covers it", async () => {
    const asked = new Date(Date.now() - 5 * 864e5);
    await withActor(SUPER, "test", async (tx) => {
      await tx
        .update(leaveRequest)
        .set({ askedAt: asked })
        .where(and(eq(leaveRequest.institutionId, a.id), isNull(leaveRequest.outcome)));
      await tx.update(division).set({ classTeacherId: noor.person, classTeacherSince: today() }).where(eq(division.id, room)); // prettier-ignore
    });
    const items = await bell({ ...teacher(noor, a.id), employmentId: null });
    const request = items.find((i) => i.key.startsWith("request:"))!;
    expect(request.at).toEqual(new Date(`${today()}T00:00:00+04:00`));

    // away the whole day, she still has the class; the coordinator, who is she here, is not asked a second time
    const job = (await jobOf(noor.userId))!;
    await withActor(SUPER, "test", (tx) =>
      tx.insert(staffLeave).values({ employmentId: job, fromDate: today(), toDate: today() }),
    );
    const grants = [...teacher(noor, a.id).grants, ...coordinator(a.id).grants];
    const both = await rings({ ...teacher(noor, a.id), grants });
    expect(both.filter((t) => t.includes("eave request")).length).toBe(1);
    expect(await rings(coordinator(a.id))).toContainEqual(expect.stringMatching(/BL-A, whose teacher is away today$/));
  });
});
