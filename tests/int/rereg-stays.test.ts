// Stage 5, task 3.2 (Y2): who stays in the same grade, and what that does to the next year asked for.
import "./setup";
import { authUserFor, rolesFor } from "./users";
import { eq, inArray } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { SessionUser } from "@/lib/auth";
import type { Role } from "@/lib/authz";
import { db } from "@/lib/db/client";
import { isAsked, placesOf, reregYears, staysScreen } from "@/lib/db/reregistration";
import { academicYear, enrolment, family, feePlan, grade, reRegistration, student } from "@/lib/db/schema";
import { setStays } from "@/lib/workflows/reregistration";
import { frozenPlan } from "@/tests/factories";
import { yearAt } from "./books";
import { newFamily } from "./family";
import { code, gradeId, OFFICER, RLC, RZG, yearOf } from "./forms";

// The real server action, with only the session and Next's cache stubbed: what a crafted request would reach.
const session = vi.hoisted(() => ({ user: null as unknown }));
vi.mock("@/lib/auth", () => ({ requireUser: async () => session.user }));
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));
const { setStaysAction } = await import("@/lib/actions/reregistration");

const COORDINATOR = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const DAY = "2027-05-01"; // the year asked from is 2027–2028, the one asked about 2028–2029
const TAG = `s5stays-${Date.now()}`;

const students: string[] = [];
const families: string[] = [];
const plans: string[] = [];
const years: string[] = [];
let next: Record<string, string>; // 2028–2029 by institution

beforeAll(async () => {
  const dates = { label: "2028-2029", startDate: "2028-04-01", endDate: "2029-03-31" };
  next = { [RLC]: await yearAt(RLC, dates), [RZG]: await yearAt(RZG, dates) };
  years.push(next[RLC]!, next[RZG]!);
});
afterAll(async () => {
  if (students.length) {
    await db().delete(reRegistration).where(inArray(reRegistration.studentId, students));
    await db().delete(enrolment).where(inArray(enrolment.studentId, students));
    await db().delete(student).where(inArray(student.id, students));
  }
  if (plans.length) await db().delete(feePlan).where(inArray(feePlan.id, plans));
  if (families.length) await db().delete(family).where(inArray(family.id, families));
  if (years.length) await db().delete(academicYear).where(inArray(academicYear.id, years));
});

/** An approved place in a year, for a new child or for `studentId`: the ids of both. */
async function child(gradeName: string, institutionId = RLC, yearId = yearOf(institutionId), studentId?: string) {
  if (!studentId) {
    const familyId = await newFamily();
    families.push(familyId);
    const n = students.length;
    const [s] = await db()
      .insert(student)
      .values({
        familyId,
        admissionNo: `RZ-1997-${n}${Date.now() % 1e6}`,
        fullName: `${TAG} ${n}`,
        dob: "2019-01-01",
        gender: "girl",
      }) // prettier-ignore
      .returning({ id: student.id });
    studentId = s!.id;
    students.push(studentId);
  }
  const gId = await gradeId(gradeName, institutionId);
  const [g] = await db().select().from(grade).where(eq(grade.id, gId));
  const [year] = await db().select().from(academicYear).where(eq(academicYear.id, yearId));
  const at = { institutionId, academicYearId: yearId, gradeId: gId, admissionType: "new" as const };
  const [plan] = await db()
    .insert(feePlan)
    .values({ ...at, ...frozenPlan(year!) })
    .returning({ id: feePlan.id });
  plans.push(plan!.id);
  const [e] = await db()
    .insert(enrolment)
    .values({
      ...at,
      studentId,
      programId: g!.programId,
      admissionDate: year!.startDate,
      feePlanId: plan!.id,
      status: "approved",
    }) // prettier-ignore
    .returning({ id: enrolment.id });
  return { id: e!.id, studentId };
}

const mark = (enrolmentId: string, stays: boolean, note: string | null = null, day = DAY) =>
  setStays(COORDINATOR, { enrolmentId, stays, note }, day);
const rowsOf = (studentId: string) => db().select().from(reRegistration).where(eq(reRegistration.studentId, studentId));
const placeOf = async (enrolmentId: string, institutionId = RLC) => {
  const { now } = await reregYears(institutionId, DAY);
  return (await placesOf(now!, db(), enrolmentId))[0]!;
};

describe("who stays in the same grade (Y2)", () => {
  it("stores one row with who, when, the note, the child's own grade's institution and year", async () => {
    const c = await child("GRADE-2");
    expect((await placeOf(c.id)).next).toMatchObject({ grade: "GRADE-3" });

    expect(await mark(c.id, true, "Agreed with the father")).toEqual({ ok: true });
    expect(await mark(c.id, true)).toEqual({ ok: true }); // again: nothing changes
    const rows = await rowsOf(c.studentId);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      enrolmentId: c.id,
      institutionId: RLC,
      academicYearId: next[RLC],
      staysBy: COORDINATOR,
      staysAt: expect.any(Date),
      staysNote: "Agreed with the father",
      askedAt: null,
    });
    expect((await placeOf(c.id)).next).toMatchObject({ grade: "GRADE-2" });
    const screen = await staysScreen(authUserFor(COORDINATOR, "academic_coordinator", RLC), { show: "stays" }, DAY);
    expect(screen.rows.map((p) => p.enrolmentId)).toContain(c.id);

    // never asked, so taking the mark off leaves nothing
    expect(await mark(c.id, false)).toEqual({ ok: true });
    expect(await rowsOf(c.studentId)).toEqual([]);
    expect((await placeOf(c.id)).next).toMatchObject({ grade: "GRADE-3" });
  });

  it("a KG 2 child goes to the other institution's year, to their own when marked, and back once asked", async () => {
    const c = await child("KG-2", RZG);
    expect((await placeOf(c.id, RZG)).next).toMatchObject({ institutionId: RLC, year: { id: next[RLC] } });

    expect(await mark(c.id, true)).toEqual({ ok: true });
    expect((await rowsOf(c.studentId))[0]).toMatchObject({ institutionId: RZG, academicYearId: next[RZG] });

    const asked = new Date("2027-05-02T08:00:00Z");
    await db().update(reRegistration).set({ askedAt: asked }).where(eq(reRegistration.studentId, c.studentId));
    expect(await mark(c.id, false)).toEqual({ ok: true });
    expect(await rowsOf(c.studentId)).toMatchObject([
      { institutionId: RLC, academicYearId: next[RLC], askedAt: asked, staysBy: null, staysAt: null, staysNote: null },
    ]);
  });

  it("a Grade 9 child finishes, is asked once marked to stay, and leaves no row when taken off", async () => {
    const c = await child("GRADE-9");
    const p = await placeOf(c.id);
    expect(p.next).toBeNull();
    expect(isAsked(p)).toBe(false);

    expect(await mark(c.id, true)).toEqual({ ok: true });
    expect(isAsked(await placeOf(c.id))).toBe(true);
    expect(await mark(c.id, false)).toEqual({ ok: true });
    expect(await rowsOf(c.studentId)).toEqual([]);
  });

  it("is refused once next year is approved or answered, without a next year, and for a withdrawn place", async () => {
    const placed = await child("GRADE-2");
    await child("GRADE-3", RLC, next[RLC], placed.studentId);
    expect(code(await mark(placed.id, true))).toBe("approved");

    const answered = await child("GRADE-2");
    expect(await mark(answered.id, true)).toEqual({ ok: true });
    await db()
      .update(reRegistration)
      .set({ answer: "not_coming_back", reason: "Moving away", answeredBy: OFFICER, answeredAt: new Date() })
      .where(eq(reRegistration.studentId, answered.studentId));
    expect(code(await mark(answered.id, false))).toBe("answered");

    const c = await child("GRADE-2");
    expect(code(await mark(c.id, true, null, "2028-05-01"))).toBe("no_next_year");

    await db()
      .update(enrolment)
      .set({ status: "withdrawn", statusReason: "Left", statusEffectiveDate: "2027-05-01" })
      .where(eq(enrolment.id, c.id));
    expect(code(await mark(c.id, true))).toBe("not_found");
    expect(await rowsOf(c.studentId)).toEqual([]);
  });

  it("the action is the coordinator's own institution's: not another's, not an admission officer", async () => {
    const as = (id: string, role: Role, institutionId: string): SessionUser => ({
      id,
      ...rolesFor(role, [institutionId]),
      isActive: true,
      institutionIds: [institutionId],
      fullName: "Test",
      email: null,
      employmentId: null,
    });
    const form = new FormData();
    form.set("note", "  ");
    const own = await child("GRADE-2");
    const other = await child("KG-2", RZG);
    const refused = { ok: false, error: { code: "not_found" } };

    session.user = as(COORDINATOR, "academic_coordinator", RLC);
    expect(await setStaysAction(other.id, true, undefined, form)).toMatchObject(refused);
    session.user = as(OFFICER, "admission_officer", RLC);
    expect(await setStaysAction(own.id, true, undefined, form)).toMatchObject(refused);
    expect([...(await rowsOf(own.studentId)), ...(await rowsOf(other.studentId))]).toEqual([]);

    session.user = as(COORDINATOR, "academic_coordinator", RLC);
    expect(await setStaysAction(own.id, true, undefined, form)).toEqual({ ok: true });
    expect(await rowsOf(own.studentId)).toMatchObject([{ staysNote: null }]);
  });
});
