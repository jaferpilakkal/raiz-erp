// Stage 5 task 4.2 (Y4): the form an answer makes, what it holds back, a mark moving it, and who may answer.
import "./setup";
import { authUserFor, rolesFor } from "./users";
import { and, asc, eq, inArray, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { SessionUser } from "@/lib/auth";
import type { Role } from "@/lib/authz";
import { db } from "@/lib/db/client";
import { answerPage, canMark, placeNow, staysScreen } from "@/lib/db/reregistration";
import {
  academicYear,
  application,
  area,
  discount,
  document,
  enrolment,
  family,
  feePlan,
  feePlanLine,
  feeType,
  feeTypeAmount,
  grade,
  reRegistration,
  student,
  transportRate,
  tuitionRate,
} from "@/lib/db/schema";
import { reRegisterInput } from "@/lib/validators/reregistration";
import { approveApplication } from "@/lib/workflows/approve";
import { saveOfficerDiscount } from "@/lib/workflows/fees";
import { notComing, reRegister, setStays, type Answering } from "@/lib/workflows/reregistration";
import { confirmApplication } from "@/lib/workflows/review";
import { frozenPlan } from "@/tests/factories";
import { yearAt } from "./books";
import { areaId, code, gradeId, OFFICER, RLC, row as formRow, RZG, view } from "./forms";
import { portal, type Child } from "./family-portal";

// The real server actions, with only the sessions and Next's cache stubbed: what a crafted request would reach.
const session = vi.hoisted(() => ({ user: null as unknown, family: null as unknown }));
vi.mock("@/lib/auth", () => ({ requireUser: async () => session.user }));
vi.mock("@/lib/auth/family", async (real) => ({
  ...(await real<typeof import("@/lib/auth/family")>()),
  requireFamily: async () => session.family,
}));
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));
const { reRegisterAction, notComingAction } = await import("@/lib/actions/family");
const { reRegisterForParentAction } = await import("@/lib/actions/reregistration");

const COORDINATOR = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const DAY = "2027-05-01"; // the year asked from is 2027–2028, the one asked about 2028–2029
const CLOSES = "2027-06-30";
const AFTER = "2027-07-01";
const START = "2028-04-01";
const TAG = `s5ans-${Date.now()}`;
const p = portal(TAG);
const next: Record<string, string> = {};
const mine: Child[] = [];
const feeTypes: string[] = [];
let onlyAtRlc = ""; // an area Raiz Global has none of by this name
let baniyas: Record<string, string> = {};

const at = (who: string) => `${who}.${TAG}@example.com`.toLowerCase();
const child = async (who: string, over: Record<string, unknown> = {}) => {
  const c = await p.admit(at(who), { studentName: `${who} ${TAG}`, ...over });
  mine.push(c);
  return c;
};
const kg2 = async (who: string) => {
  const c = await p.atGlobal(at(who), {
    studentName: `${who} ${TAG}`,
    gradeId: await gradeId("KG-2"),
    dob: "2021-05-01",
  });
  mine.push(c);
  return c;
};
/** As the opening asks: the child's row for the year of the grade they go to. */
const ask = (c: Child, goes = RLC) =>
  db().insert(reRegistration).values({
    studentId: c.studentId,
    enrolmentId: c.enrolmentId,
    institutionId: goes,
    academicYearId: next[goes]!,
    askedAt: new Date(),
  });
const rowOf = async (c: Child) =>
  (await db().select().from(reRegistration).where(eq(reRegistration.studentId, c.studentId)))[0]!;
const formsOf = (c: Child) => db().select().from(application).where(eq(application.studentId, c.studentId));
const waitingOf = async (c: Child) => (await formsOf(c)).find((a) => a.status !== "rejected");
const studentOf = async (c: Child) => (await db().select().from(student).where(eq(student.id, c.studentId)))[0]!;
const familyRow = async (c: Child) => (await db().select().from(family).where(eq(family.id, c.familyId)))[0]!;
const thisYear = async (c: Child) => {
  const [e] = await db().select().from(enrolment).where(eq(enrolment.id, c.enrolmentId));
  const [plan] = await db().select().from(feePlan).where(eq(feePlan.id, e!.feePlanId));
  const lines = await db()
    .select()
    .from(feePlanLine)
    .where(eq(feePlanLine.feePlanId, e!.feePlanId))
    .orderBy(asc(feePlanLine.id));
  return { e, plan, lines };
};

/** The page of Y4 as the record fills it, with what the parent changes. */
const page = async (c: Child, who: string, over: Record<string, unknown> = {}) =>
  reRegisterInput.parse({
    enrolmentId: c.enrolmentId,
    version: (await waitingOf(c))?.version ?? 0,
    email: at(who),
    fatherMobile: "+971 50 000 0101",
    areaId: baniyas[RLC],
    villaDetails: "Villa 1",
    transportOptIn: "no",
    ...over,
  });
const send = async (c: Child, who: string, over: Record<string, unknown> = {}, by?: Answering, day = DAY) =>
  reRegister(by ?? { userId: OFFICER }, await page(c, who, over), {}, day);
const no = (c: Child, day = DAY) =>
  notComing({ userId: OFFICER }, { enrolmentId: c.enrolmentId, reason: "Moving" }, day);
/** What the coordinator's list offers for the child. */
const markable = async (c: Child) => canMark((await placeNow(c.enrolmentId, DAY))!.place);
const mark = (c: Child, stays: boolean) =>
  setStays(COORDINATOR, { enrolmentId: c.enrolmentId, stays, note: null }, DAY);

beforeAll(async () => {
  const dates = { label: "2028-2029", startDate: START, endDate: "2029-03-31" };
  for (const i of [RLC, RZG]) next[i] = await yearAt(i, dates);
  baniyas = { [RLC]: await areaId("Baniyas", RLC), [RZG]: await areaId("Baniyas", RZG) };
  for (const i of [RLC, RZG]) {
    const grades = await db().select().from(grade).where(eq(grade.institutionId, i));
    await db()
      .insert(tuitionRate)
      .values(
        grades.map((g) => ({
          institutionId: i,
          academicYearId: next[i]!,
          programId: g.programId,
          gradeId: g.id,
          annualNew: 1000,
          annualRereg: 900,
        })),
      );
    await db()
      .insert(transportRate)
      .values({ institutionId: i, academicYearId: next[i]!, areaId: baniyas[i]!, monthlyFee: i === RLC ? 330 : 300 });
    for (const [name, appliesTo, amount, sortOrder] of [
      ["Books", "all_in_grade", 500, 1],
      ["Registration", "new_admissions", 200, 2],
    ] as const) {
      const [t] = await db()
        .insert(feeType)
        .values({
          institutionId: i,
          academicYearId: next[i]!,
          name,
          chargeBasis: "one_time",
          appliesTo,
          sortOrder,
          term: 1,
        })
        .returning({ id: feeType.id });
      feeTypes.push(t!.id);
      await db()
        .insert(feeTypeAmount)
        .values(grades.map((g) => ({ feeTypeId: t!.id, gradeId: g.id, amount })));
    }
  }
  const [only] = await db()
    .insert(area)
    .values({ institutionId: RLC, name: `${TAG} Only` })
    .returning({ id: area.id });
  onlyAtRlc = only!.id;
  await db()
    .update(academicYear)
    .set({ reregOpens: "2027-04-10", reregCloses: CLOSES, reregOpenedAt: new Date() })
    .where(inArray(academicYear.id, Object.values(next)));
});

afterAll(async () => {
  const ids = mine.map((c) => c.studentId);
  const years = Object.values(next);
  if (ids.length) {
    await db().delete(reRegistration).where(inArray(reRegistration.studentId, ids));
    // an approved place has its letter, which a trigger keeps from being deleted
    await db().transaction(async (tx) => {
      await tx.execute(sql`set local session_replication_role = replica`);
      const placed = tx
        .select({ id: enrolment.id })
        .from(enrolment)
        .where(and(inArray(enrolment.studentId, ids), inArray(enrolment.academicYearId, years)));
      await tx.delete(document).where(inArray(document.enrolmentId, placed));
    });
    const later = await db()
      .delete(enrolment)
      .where(and(inArray(enrolment.studentId, ids), inArray(enrolment.academicYearId, years)))
      .returning({ plan: enrolment.feePlanId });
    const forms = await db()
      .delete(application)
      .where(inArray(application.studentId, ids))
      .returning({ plan: application.feePlanId });
    const plans = [...later, ...forms].flatMap((r) => r.plan ?? []);
    if (plans.length) await db().delete(feePlan).where(inArray(feePlan.id, plans));
  }
  await p.cleanup();
  await db().delete(feeTypeAmount).where(inArray(feeTypeAmount.feeTypeId, feeTypes));
  await db().delete(feeType).where(inArray(feeType.id, feeTypes));
  await db().delete(transportRate).where(inArray(transportRate.academicYearId, years));
  await db().delete(tuitionRate).where(inArray(tuitionRate.academicYearId, years));
  await db().delete(area).where(eq(area.id, onlyAtRlc));
  await db().delete(academicYear).where(inArray(academicYear.id, years));
});

describe("the form an answer makes (Y4)", () => {
  it("is the next grade's ordinary form, from the record, priced at the re-registration rate", async () => {
    const c = await child("Aisha");
    await ask(c);
    expect(await send(c, "Aisha")).toEqual({ ok: true });
    const forms = await formsOf(c);
    expect(forms).toHaveLength(1);
    const s = await studentOf(c);
    expect(forms[0]).toMatchObject({
      institutionId: RLC,
      academicYearId: next[RLC],
      gradeId: await gradeId("GRADE-8"),
      admissionType: "re_registration",
      studentId: c.studentId,
      admissionNo: s.admissionNo,
      claimedAdmissionNo: s.admissionNo,
      admissionDate: START,
      studentName: s.fullName,
      dob: s.dob,
      previousSchool: null,
      completedClass: null,
      status: "submitted",
      source: "public_form",
      submittedByUserId: null,
    });
    expect(await rowOf(c)).toMatchObject({ answer: "re_register", applicationId: forms[0]!.id, changed: [] });
    expect(await rowOf(c)).toMatchObject({ heldAddress: null, heldPinLat: null, heldPinLng: null });

    const fees = (await view(forms[0]!.id)).result!;
    expect(fees.totals.year).toBe(1400); // tuition 900 and books 500
    expect(fees.terms).toEqual([770, 360, 270]);
    expect(fees.lines.find((l) => l.label === "Registration fee")).toMatchObject({ annual: 0 });
    const shown = (await answerPage(c.enrolmentId, DAY))!.fees!;
    expect(shown.none).toMatchObject({ year: 1400, terms: [770, 360, 270] });
    expect(shown.none.lines.map((l) => l.label)).toEqual(["Books fee", "Tuition"]);
  });

  it("holds the new home and pin, leaving this year's address, bus and fees", async () => {
    const c = await child("Bela");
    await ask(c);
    const before = { year: await thisYear(c), family: await familyRow(c) };
    const home = { villaDetails: "Villa 40", transportOptIn: "yes", pinLat: "24.4", pinLng: "54.6" };
    expect(await send(c, "Bela", home)).toEqual({ ok: true });
    expect(await rowOf(c)).toMatchObject({
      heldAddress: "Villa 40",
      heldPinLat: 24.4,
      heldPinLng: 54.6,
      changed: ["home", "transport"],
    });
    expect(await thisYear(c)).toEqual(before.year);
    expect(await familyRow(c)).toEqual(before.family);

    // the same area and transport, the same figures on the page and on the form
    const [form] = await formsOf(c);
    const fees = (await view(form!.id)).result!;
    expect(fees.totals.year).toBe(4700); // and ten months of 330
    expect(fees.terms).toEqual([1760, 1680, 1260]);
    const shown = (await answerPage(c.enrolmentId, DAY))!.fees!;
    expect(shown.byArea[baniyas[RLC]!]).toMatchObject({ year: fees.totals.year, terms: fees.terms });
  });

  it("names what changed", async () => {
    const c = await child("Cyra");
    await ask(c);
    const over = {
      fatherMobile: "+971 50 000 0202",
      villaDetails: "Villa 2",
      transportOptIn: "yes",
      healthAllergies: "Peanuts",
    };
    expect(await send(c, "Cyra", over)).toEqual({ ok: true });
    expect((await rowOf(c)).changed).toEqual(["contacts", "home", "transport", "health"]);
  });

  it("carries allergies and medication to the record when the office approves it (gap 7)", async () => {
    const c = await child("Dina");
    await ask(c);
    expect(await send(c, "Dina", { healthAllergies: "Peanuts", healthMedication: "Inhaler" })).toEqual({ ok: true });
    const [form] = await formsOf(c);
    const confirmed = await confirmApplication(
      OFFICER,
      form!.id,
      {
        version: form!.version,
        gradeId: form!.gradeId,
        admissionType: "re_registration",
        admissionNo: form!.admissionNo!,
        admissionDate: START,
      },
      "confirm",
    );
    expect(code(confirmed)).toBe("ok");
    expect(code(await approveApplication(OFFICER, form!.id))).toBe("ok");
    expect(await studentOf(c)).toMatchObject({ healthAllergies: "Peanuts", healthMedication: "Inhaler" });
  });

  it("goes to Grade 1 at Raiz Learning Centre for KG 2, with the area of the same name", async () => {
    const c = await kg2("Elan");
    await ask(c);
    expect((await answerPage(c.enrolmentId, DAY))!.values.areaId).toBe(baniyas[RLC]);
    expect(await send(c, "Elan")).toEqual({ ok: true });
    expect(await formsOf(c)).toMatchObject([
      {
        institutionId: RLC,
        academicYearId: next[RLC],
        gradeId: await gradeId("GRADE-1", RLC),
        areaId: baniyas[RLC],
      },
    ]);
  });

  it("is updated by a second answer, keeping what the office corrected, and comes back from needs_info", async () => {
    const c = await child("Faye");
    await ask(c);
    expect(await send(c, "Faye")).toEqual({ ok: true });
    const [first] = await formsOf(c);
    await db()
      .update(application)
      .set({ studentName: "Faye Corrected", status: "needs_info", needsInfoNote: "Which villa?" })
      .where(eq(application.id, first!.id));
    expect(await send(c, "Faye", { villaDetails: "Villa 9" })).toEqual({ ok: true });
    const forms = await formsOf(c);
    expect(forms).toHaveLength(1);
    expect(forms[0]).toMatchObject({
      id: first!.id,
      version: first!.version + 1,
      studentName: "Faye Corrected",
      villaDetails: "Villa 9",
      status: "submitted",
    });
  });

  it("is a new form after Not coming back", async () => {
    const c = await child("Gia");
    await ask(c);
    expect(await send(c, "Gia")).toEqual({ ok: true });
    expect(await no(c)).toEqual({ ok: true });
    expect(await send(c, "Gia")).toEqual({ ok: true });
    const forms = await formsOf(c);
    expect(forms.map((f) => f.status).sort()).toEqual(["rejected", "submitted"]);
    expect((await rowOf(c)).applicationId).toBe(forms.find((f) => f.status === "submitted")!.id);
  });

  it("claims the sibling discount given this year, and shows it", async () => {
    const c = await child("Hana");
    const [e] = await db().select().from(enrolment).where(eq(enrolment.id, c.enrolmentId));
    await db()
      .insert(discount)
      .values({ feePlanId: e!.feePlanId, kind: "sibling", name: "Sibling", percent: 10, createdBy: OFFICER });
    await ask(c);
    expect(await send(c, "Hana")).toEqual({ ok: true });
    expect(await formsOf(c)).toMatchObject([{ siblingClaimed: true }]);
    expect((await answerPage(c.enrolmentId, DAY))!.sibling).toBe(10);
  });
});

describe("what happens between the answer and the approval", () => {
  /** This year's grade put right, as "Officer confirms" does: the place and its plan. */
  const corrected = (c: Child, gradeName: string) =>
    db().transaction(async (tx) => {
      const id = await gradeId(gradeName);
      const [e] = await tx
        .update(enrolment)
        .set({ gradeId: id })
        .where(eq(enrolment.id, c.enrolmentId))
        .returning({ plan: enrolment.feePlanId });
      await tx.update(feePlan).set({ gradeId: id }).where(eq(feePlan.id, e!.plan));
    });
  const kg1 = async (who: string) => {
    const c = await p.atGlobal(at(who), { studentName: `${who} ${TAG}` });
    mine.push(c);
    await ask(c, RZG);
    return c;
  };

  it("a second answer keeps the day of the first, so a bus changed in between is still looked at", async () => {
    const c = await child("Uma");
    await ask(c);
    expect(await send(c, "Uma")).toEqual({ ok: true });
    const [first] = await formsOf(c);
    expect(await send(c, "Uma", { villaDetails: "Villa 7" })).toEqual({ ok: true });
    expect((await formsOf(c))[0]).toMatchObject({ villaDetails: "Villa 7", submittedAt: first!.submittedAt });
  });

  it("an older page is refused, and what the office corrected stays", async () => {
    const c = await child("Vera");
    await ask(c);
    expect(await send(c, "Vera")).toEqual({ ok: true });
    const [form] = await formsOf(c);
    const older = await page(c, "Vera");
    await db()
      .update(application)
      .set({ villaDetails: "Villa 1, corrected", version: form!.version + 1 })
      .where(eq(application.id, form!.id));
    expect(code(await reRegister({ userId: OFFICER }, older, {}, DAY))).toBe("stale");
    expect((await formsOf(c))[0]).toMatchObject({ villaDetails: "Villa 1, corrected" });
  });

  it("two answers sent at once make one form", async () => {
    const c = await child("Wafa");
    await ask(c);
    const input = await page(c, "Wafa");
    const both = await Promise.all([1, 2].map(() => reRegister({ userId: OFFICER }, input, {}, DAY)));
    expect(both.filter((r) => r.ok)).toHaveLength(1);
    expect(await formsOf(c)).toHaveLength(1);
  });

  it("a grade corrected after the question sends the answer where the child goes now", async () => {
    const c = await kg1("Xenia");
    await corrected(c, "KG-2");
    expect(await send(c, "Xenia")).toEqual({ ok: true });
    expect(await formsOf(c)).toMatchObject([{ institutionId: RLC, gradeId: await gradeId("GRADE-1", RLC) }]);
    expect(await rowOf(c)).toMatchObject({ institutionId: RLC, academicYearId: next[RLC] });
  });

  it("and the form that waited follows with the next answer", async () => {
    const c = await kg1("Yara");
    expect(await send(c, "Yara", { areaId: baniyas[RZG] })).toEqual({ ok: true });
    const [form] = await formsOf(c);
    expect(form).toMatchObject({ institutionId: RZG, gradeId: await gradeId("KG-2") });
    await corrected(c, "KG-2");
    expect(await answerPage(c.enrolmentId, DAY)).toMatchObject({ next: "Grade 1", values: { areaId: baniyas[RLC] } });
    expect(await send(c, "Yara")).toEqual({ ok: true });
    expect(await formsOf(c)).toMatchObject([
      { id: form!.id, institutionId: RLC, academicYearId: next[RLC], gradeId: await gradeId("GRADE-1", RLC) },
    ]);
    expect(await rowOf(c)).toMatchObject({ institutionId: RLC, academicYearId: next[RLC], applicationId: form!.id });
    // taken back while it is for another institution than the child goes to: the row stays with its form
    await corrected(c, "KG-1");
    expect(await no(c)).toEqual({ ok: true });
    expect(await rowOf(c)).toMatchObject({ answer: "not_coming_back", institutionId: RLC, applicationId: form!.id });
  });

  it("shows the grade, the fees and the months of the form the office corrected", async () => {
    const c = await child("Zain");
    await ask(c);
    expect(await send(c, "Zain", { transportOptIn: "yes" })).toEqual({ ok: true });
    const [form] = await formsOf(c);
    await db()
      .update(tuitionRate)
      .set({ annualRereg: 1900 })
      .where(and(eq(tuitionRate.academicYearId, next[RLC]!), eq(tuitionRate.gradeId, await gradeId("GRADE-9"))));
    await db()
      .update(application)
      .set({ gradeId: await gradeId("GRADE-9"), admissionDate: "2028-09-01", version: form!.version + 1 })
      .where(eq(application.id, form!.id));
    const fees = (await view(form!.id)).result!;
    const shown = (await answerPage(c.enrolmentId, DAY))!;
    expect(shown.next).toBe("Grade 9");
    expect(shown.fees!.byArea[baniyas[RLC]!]).toMatchObject({ year: fees.totals.year, terms: fees.terms });
  });
});

describe("an answer that is refused writes nothing", () => {
  const state = async (c: Child) => ({ forms: await formsOf(c), row: await rowOf(c), family: await familyRow(c) });

  it("another family's email, another institution's area, a child not asked, after the last day", async () => {
    const other = await child("Ines");
    const c = await child("Jana");
    await ask(c);
    const before = await state(c);
    expect(await send(c, "Jana", { email: at("Ines") })).toMatchObject({
      ok: false,
      error: { fields: { email: expect.any(String) } },
    });
    expect(await send(c, "Jana", { areaId: baniyas[RZG] })).toMatchObject({
      ok: false,
      error: { fields: { areaId: expect.any(String) } },
    });
    expect(code(await send(c, "Jana", {}, undefined, AFTER))).toBe("closed");
    expect(code(await send(other, "Ines"))).toBe("not_asked");
    expect(await state(c)).toEqual(before);
    expect(await formsOf(other)).toEqual([]);

    // the office still answers for a parent who calls, with who said so
    expect(await send(c, "Jana", {}, { userId: OFFICER, saidSo: "Mother, by phone" }, AFTER)).toEqual({ ok: true });
    expect(await rowOf(c)).toMatchObject({ saidSo: "Mother, by phone", answeredBy: OFFICER });
    expect(await formsOf(c)).toMatchObject([{ source: "manual", submittedByUserId: OFFICER }]);
  });

  // with the Year end page (stage 5, task 7.3)
  it.todo("the office answers after the year has ended too (gap 6)");

  it("next year's place approved already", async () => {
    const c = await child("Lena");
    await ask(c);
    const [e] = await db().select().from(enrolment).where(eq(enrolment.id, c.enrolmentId));
    const at8 = {
      institutionId: RLC,
      academicYearId: next[RLC]!,
      gradeId: await gradeId("GRADE-8"),
      admissionType: "re_registration" as const,
    };
    const [fp] = await db()
      .insert(feePlan)
      .values({ ...at8, ...frozenPlan({ startDate: START, termMonths: [7, 480, 3584] }) })
      .returning({ id: feePlan.id });
    await db()
      .insert(enrolment)
      .values({ ...at8, studentId: c.studentId, programId: e!.programId, feePlanId: fp!.id, status: "approved" });
    expect(code(await send(c, "Lena"))).toBe("approved");
    expect(await formsOf(c)).toEqual([]);
  });

  it("another open form with the child's number", async () => {
    const c = await child("Mira");
    await ask(c);
    const number = (await studentOf(c)).admissionNo;
    const stray = await p.f.submit({ email: at("stray") });
    await db()
      .update(application)
      .set({ academicYearId: next[RLC]!, admissionNo: number })
      .where(eq(application.id, stray));
    expect(await send(c, "Mira")).toMatchObject({
      ok: false,
      error: { message: expect.stringContaining("another form") },
    });
    expect(await formsOf(c)).toEqual([]);
    expect((await rowOf(c)).answer).toBeNull();
    await db().delete(application).where(eq(application.id, stray));
  });
});

describe("a mark set or taken off while the form waits (Y2)", () => {
  it("moves the form and its plan to the same grade again, and back", async () => {
    const c = await child("Nora", { gradeId: await gradeId("GRADE-2") });
    await ask(c);
    expect(await send(c, "Nora")).toEqual({ ok: true });
    const [form] = await formsOf(c);
    const saved = { version: 0, name: "Staff child", percent: 5, flat: 0 };
    expect(code(await saveOfficerDiscount(OFFICER, form!.id, saved))).toBe("ok");
    const grades = async () => {
      const a = await formRow(form!.id);
      const [fp] = await db().select().from(feePlan).where(eq(feePlan.id, a.feePlanId!));
      return [a.gradeId, fp!.gradeId];
    };

    expect(await markable(c)).toBe(true); // beside "Re-registered"
    expect(await mark(c, true)).toEqual({ ok: true });
    expect(await markable(c)).toBe(true); // and back
    const g2 = await gradeId("GRADE-2");
    expect(await grades()).toEqual([g2, g2]);
    expect(await rowOf(c)).toMatchObject({ answer: "re_register", applicationId: form!.id, staysBy: COORDINATOR });
    const screen = await staysScreen(authUserFor(COORDINATOR, "academic_coordinator", RLC), { show: "stays" }, DAY);
    expect(screen.rows.map((r) => r.enrolmentId)).toContain(c.enrolmentId);

    expect(await mark(c, false)).toEqual({ ok: true });
    const g3 = await gradeId("GRADE-3");
    expect(await grades()).toEqual([g3, g3]);
    expect((await rowOf(c)).staysBy).toBeNull();
  });

  it("moves a KG 2 child across institutions and years, with the area of the same name", async () => {
    const c = await kg2("Omar");
    await ask(c);
    expect(await send(c, "Omar")).toEqual({ ok: true });
    const [form] = await formsOf(c);

    expect(await mark(c, true)).toEqual({ ok: true });
    expect(await formRow(form!.id)).toMatchObject({
      institutionId: RZG,
      academicYearId: next[RZG],
      gradeId: await gradeId("KG-2"),
      areaId: baniyas[RZG],
    });
    expect(await rowOf(c)).toMatchObject({ institutionId: RZG, academicYearId: next[RZG], applicationId: form!.id });

    expect(await mark(c, false)).toEqual({ ok: true });
    expect(await formRow(form!.id)).toMatchObject({
      institutionId: RLC,
      academicYearId: next[RLC],
      gradeId: await gradeId("GRADE-1", RLC),
      areaId: baniyas[RLC],
    });
    expect(await rowOf(c)).toMatchObject({ institutionId: RLC, academicYearId: next[RLC] });
  });

  it("is refused when the other institution has no area of that name, the form left as it was", async () => {
    const c = await kg2("Pia");
    await ask(c);
    expect(await send(c, "Pia", { areaId: onlyAtRlc })).toEqual({ ok: true });
    const [form] = await formsOf(c);
    expect(code(await mark(c, true))).toBe("no_area");
    expect(await formsOf(c)).toEqual([form]);
    expect((await rowOf(c)).staysBy).toBeNull();
  });

  it("is refused for a child who is not coming back", async () => {
    const c = await child("Qadir");
    await ask(c);
    expect(await no(c)).toEqual({ ok: true });
    expect(await markable(c)).toBe(false);
    expect(code(await mark(c, true))).toBe("answered");
  });

  it("cannot be taken off a Grade 9 child who re-registered", async () => {
    const c = await child("Rami", { gradeId: await gradeId("GRADE-9"), dob: "2013-03-04" });
    expect(await mark(c, true)).toEqual({ ok: true });
    await db().update(reRegistration).set({ askedAt: new Date() }).where(eq(reRegistration.studentId, c.studentId));
    expect(await send(c, "Rami")).toEqual({ ok: true });
    const forms = await formsOf(c);
    expect(forms).toMatchObject([{ gradeId: await gradeId("GRADE-9") }]);
    expect(await markable(c)).toBe(false);
    expect(code(await mark(c, false))).toBe("answered");
    expect(await formsOf(c)).toEqual(forms);
  });
});

describe("the actions are the child's own family's, or the institution's office's", () => {
  const form = (over: Record<string, string> = {}) => {
    const fd = new FormData();
    const fields = {
      version: "0",
      email: at("x"),
      villaDetails: "Villa 1",
      areaId: baniyas[RLC]!,
      reason: "Moving",
      ...over,
    };
    for (const [k, v] of Object.entries(fields)) fd.set(k, v);
    return fd;
  };
  const refused = { ok: false, error: { code: "not_found" } };

  it("refuses another family's child, and a coordinator or another institution's officer", async () => {
    const own = await child("Sami");
    const c = await child("Tara");
    await ask(c);
    session.family = { userId: OFFICER, familyId: own.familyId, email: at("Sami"), name: "Fictional" };
    expect(await reRegisterAction(c.enrolmentId, undefined, form())).toMatchObject(refused);
    expect(await notComingAction(c.enrolmentId, undefined, form())).toMatchObject(refused);

    const as = (role: Role, institutionId: string): SessionUser => ({
      id: OFFICER,
      ...rolesFor(role, [institutionId]),
      isActive: true,
      institutionIds: [institutionId],
      fullName: "Test",
      email: null,
      employmentId: null,
    });
    for (const user of [as("academic_coordinator", RLC), as("admission_officer", RZG)]) {
      session.user = user;
      const sent = form({ saidSo: "Mother, by phone" });
      expect(await reRegisterForParentAction(c.enrolmentId, undefined, sent)).toMatchObject(refused);
    }
    expect(await formsOf(c)).toEqual([]);
    expect((await rowOf(c)).answer).toBeNull();
  });
});
