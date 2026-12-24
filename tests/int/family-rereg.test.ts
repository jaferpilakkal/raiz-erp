// Stage 5 task 4.1 (Y3): the question of next year on the parent's Home, and the answer to it.
import "./setup";
import { and, eq, inArray } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { db } from "@/lib/db/client";
import { familyQuestions } from "@/lib/db/reregistration";
import { academicYear, application, enrolment, feePlan, reRegistration } from "@/lib/db/schema";
import { reRegisterInput } from "@/lib/validators/reregistration";
import { notComing, reRegister } from "@/lib/workflows/reregistration";
import { frozenPlan } from "@/tests/factories";
import { yearAt } from "./books";
import { areaId, code, gradeId, RLC, RZG } from "./forms";
import { portal, type Child } from "./family-portal";

const TAG = `s5fr-${Date.now()}`;
const ADMIN = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const EMAIL = `${TAG}@example.com`.toLowerCase();
const DAY = "2028-01-15"; // the year asked from is 2027–2028, the one asked about 2028–2029
const OPENS = "2028-01-10";
const CLOSES = "2028-02-10";
const AFTER = "2028-02-11";
const PARENT = { userId: ADMIN }; // any id: `answered_by` has no foreign key
const p = portal(TAG);
const next: Record<string, string> = {};

let aisha: Child; // Grade 7, Raiz Learning Centre
let bilal: Child; // KG 2, Raiz Global: Aisha's brother
let gone: Child; // withdrawn
let unasked: Child;

const asked = () => [aisha, bilal, gone];
const all = () => [aisha, bilal, gone, unasked];
const studentIds = () => all().map((c) => c.studentId);
const questions = (day = DAY) => familyQuestions(aisha.familyId, day);
const of = async (c: Child, day = DAY) => (await questions(day)).find((q) => q.enrolmentId === c.enrolmentId);
const rowOf = async (c: Child) =>
  (await db().select().from(reRegistration).where(eq(reRegistration.studentId, c.studentId)))[0]!;
const formOf = async (id: string) => (await db().select().from(application).where(eq(application.id, id)))[0]!;
const no = (c: Child, by: Parameters<typeof notComing>[0] = PARENT, day = DAY) =>
  notComing(by, { enrolmentId: c.enrolmentId, reason: "Moving away" }, day);
const yes = async (c: Child, day = DAY) =>
  reRegister(
    PARENT,
    reRegisterInput.parse({
      enrolmentId: c.enrolmentId,
      version: 0, // each of these answers is the first, or comes after a form that was taken back
      email: EMAIL,
      fatherMobile: "+971 50 000 0101",
      fatherWhatsapp: "",
      fatherEmail: "",
      motherMobile: "",
      motherWhatsapp: "",
      motherEmail: "",
      areaId: await areaId("Baniyas", RLC),
      villaDetails: "Villa 1",
      transportOptIn: "no",
      healthConditions: "",
      healthAllergies: "",
      healthMedication: "",
    }),
    {},
    day,
  );

/** No answer, mark, form or next year's place. */
const reset = async () => {
  await db().delete(reRegistration).where(inArray(reRegistration.studentId, studentIds()));
  // the forms an answer made, never the admission forms
  await db()
    .delete(application)
    .where(and(inArray(application.studentId, studentIds()), eq(application.admissionType, "re_registration")));
  const ids = Object.values(next);
  const placed = await db().select().from(enrolment).where(inArray(enrolment.academicYearId, ids));
  const mine = placed.filter((e) => studentIds().includes(e.studentId));
  if (mine.length) {
    await db().delete(enrolment).where(inArray(enrolment.id, mine.map((e) => e.id))); // prettier-ignore
    await db().delete(feePlan).where(inArray(feePlan.id, mine.map((e) => e.feePlanId))); // prettier-ignore
  }
};

beforeAll(async () => {
  const dates = { label: "2028-2029", startDate: "2028-04-01", endDate: "2029-03-31" };
  for (const id of [RLC, RZG]) next[id] = await yearAt(id, dates);
  await db()
    .update(academicYear)
    .set({ reregOpens: OPENS, reregCloses: CLOSES, reregOpenedAt: new Date() })
    .where(inArray(academicYear.id, Object.values(next)));
  aisha = await p.admit(EMAIL, { studentName: `Aisha ${TAG}` });
  bilal = await p.atGlobal(EMAIL, { studentName: `Bilal ${TAG}`, gradeId: await gradeId("KG-2"), dob: "2021-05-01" });
  gone = await p.admit(EMAIL, { studentName: `Chloe ${TAG}`, dob: "2016-06-06" });
  unasked = await p.admit(EMAIL, { studentName: `Dana ${TAG}`, dob: "2017-07-07" });
  await p.withdraw(gone, "2027-05-01");
}, 60_000);

beforeEach(async () => {
  await reset();
  // KG 2 goes to Raiz Learning Centre's year
  await db()
    .insert(reRegistration)
    .values(
      asked().map((c) => ({
        studentId: c.studentId,
        enrolmentId: c.enrolmentId,
        academicYearId: next[RLC]!,
        institutionId: RLC,
        askedAt: new Date(),
      })),
    );
});

afterAll(async () => {
  await reset();
  await db()
    .delete(academicYear)
    .where(inArray(academicYear.id, Object.values(next)));
  await p.cleanup();
});

describe("the question of next year on the parent's Home", () => {
  it("shows each child asked, at both institutions, with their own next grade", async () => {
    expect(await questions()).toMatchObject([
      { enrolmentId: aisha.enrolmentId, now: "Grade 7", next: "Grade 8", state: "ask", closes: CLOSES },
      { enrolmentId: bilal.enrolmentId, now: "KG 2", next: "Grade 1", state: "ask", closes: CLOSES },
    ]);
  });

  it("records Not coming back with its reason", async () => {
    expect(await no(bilal)).toEqual({ ok: true });
    expect(await rowOf(bilal)).toMatchObject({ answer: "not_coming_back", reason: "Moving away" });
    expect(await of(bilal)).toMatchObject({ state: "not_coming", open: true });
  });

  it("takes a sent answer back and forth until the school decides", async () => {
    expect(await yes(aisha)).toEqual({ ok: true });
    expect(await of(aisha)).toMatchObject({ state: "sent", open: true });
    const first = (await rowOf(aisha)).applicationId!;

    expect(await no(aisha)).toEqual({ ok: true });
    expect(await formOf(first)).toMatchObject({ status: "rejected", rejectionReason: "Not coming back" });
    expect(await of(aisha)).toMatchObject({ state: "not_coming" });

    expect(await yes(aisha)).toEqual({ ok: true });
    const second = (await rowOf(aisha)).applicationId!;
    expect(second).not.toBe(first);
    expect(await formOf(second)).toMatchObject({ status: "submitted" });
    expect(await of(aisha)).toMatchObject({ state: "sent" });
  });

  it("refuses a parent after the last day, while the office still answers", async () => {
    expect(code(await no(aisha, PARENT, AFTER))).toBe("closed");
    expect(await of(aisha, AFTER)).toMatchObject({ state: "call", open: false });
    expect(await no(aisha, { userId: ADMIN, saidSo: "The father, by phone" }, AFTER)).toEqual({ ok: true });
    expect(await of(aisha, AFTER)).toMatchObject({ state: "not_coming", open: false });
  });

  it("says the grade again for a child marked to stay", async () => {
    await db()
      .update(reRegistration)
      .set({ staysBy: ADMIN, staysAt: new Date() })
      .where(eq(reRegistration.studentId, aisha.studentId));
    expect(await of(aisha)).toMatchObject({ next: "Grade 7 again" });
  });

  it("shows a child whose next place is approved, and refuses a new answer", async () => {
    const [e] = await db().select().from(enrolment).where(eq(enrolment.id, aisha.enrolmentId));
    const [year] = await db().select().from(academicYear).where(eq(academicYear.id, next[RLC]!));
    const at = { institutionId: RLC, academicYearId: next[RLC]!, gradeId: await gradeId("GRADE-8"), admissionType: "new" as const }; // prettier-ignore
    const [plan] = await db()
      .insert(feePlan)
      .values({ ...at, ...frozenPlan(year!) })
      .returning({ id: feePlan.id });
    await db()
      .insert(enrolment)
      .values({ ...at, studentId: aisha.studentId, programId: e!.programId, feePlanId: plan!.id, status: "approved" });
    expect(await of(aisha)).toMatchObject({ state: "placed", next: "Grade 8", letterId: null });
    expect(code(await no(aisha))).toBe("approved");
  });
});
