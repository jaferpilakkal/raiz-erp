// Stage 5 task 5.2 (Y6): approving what the parents answered, one and many at once.
import "./setup";
import { asc, eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { listApplications } from "@/lib/db/applications";
import type { AuthUser } from "@/lib/authz";
import { db } from "@/lib/db/client";
import { latestDocument } from "@/lib/db/documents";
import { enrolment, family, feePlan, feePlanLine, guardian, reRegistration, student } from "@/lib/db/schema";
import type { LetterSnapshot } from "@/lib/documents/letter";
import { approveApplication, approveMany } from "@/lib/workflows/approve";
import { confirmApplication, saveApplicationSection } from "@/lib/workflows/review";
import type { Child } from "./family-portal";
import { code, gradeId, OFFICER, RLC, row as formRow, RZG, view } from "./forms";
import { AUTUMN, nextYear, START } from "./next-year";
import { rolesFor } from "./users";

const TAG = `s5apr-${Date.now()}`;
const y = nextYear(TAG);
const officer: AuthUser = {
  id: OFFICER,
  ...rolesFor("admission_officer", [RLC]),
  isActive: true,
  institutionIds: [RLC],
};
beforeAll(() => y.setup(), 60_000);
afterAll(() => y.cleanup(), 60_000);

/** Everything of this year's place that an approval must leave alone. */
const thisYear = async (c: Child) => {
  const e = await y.place(c);
  const plan = await db().select().from(feePlan).where(eq(feePlan.id, e.feePlanId));
  const lines = await db().select().from(feePlanLine).where(eq(feePlanLine.feePlanId, e.feePlanId)).orderBy(asc(feePlanLine.id)); // prettier-ignore
  return { e, plan, lines };
};
const person = async (c: Child) => (await db().select().from(student).where(eq(student.id, c.studentId)))[0]!;
const father = async (c: Child) =>
  (await db().select().from(guardian).where(eq(guardian.familyId, c.familyId))).find((g) => g.relation === "father")!;
const letterOf = async (enrolmentId: string) => (await latestDocument(db(), enrolmentId, "admission_letter"))!;
const listed = async (formId: string) =>
  (await listApplications(officer, {}, { limit: null })).find((r) => r.id === formId)!;

describe("Approve n chosen (Y6)", () => {
  it("makes next year's places at the re-registration rate, keeps the number, and leaves this year alone", async () => {
    // nobody has paid anything of this year: what is owed never stops an approval (Y0)
    const [aisha, omar] = [await y.child("Aisha"), await y.child("Omar")];
    const forms = [await y.answer(aisha, "Aisha"), await y.answer(omar, "Omar")];
    const before = [await thisYear(aisha), await thisYear(omar)];
    expect(await approveMany(OFFICER, forms)).toEqual({ approved: 2, refused: [], letters: [] });
    for (const [i, c] of [aisha, omar].entries()) {
      const e = (await y.nextPlace(c))!;
      expect(e).toMatchObject({
        institutionId: RLC,
        academicYearId: y.next[RLC],
        gradeId: await gradeId("GRADE-8"),
        admissionType: "re_registration",
        admissionDate: START,
        status: "approved",
        divisionId: null,
      });
      expect((await view(forms[i]!)).result!.totals.year).toBe(1400); // tuition 900 and books 500, no registration
      expect(await thisYear(c)).toEqual(before[i]);
      expect(await letterOf(e.id)).toMatchObject({ version: 1, reason: "approval" });
      // the letters of many take their turn in the queue
      expect((await y.rowOf(c)).mailQueuedAt).not.toBeNull();
    }
    expect((await person(aisha)).admissionNo).toBe((await formRow(forms[0]!)).admissionNo);
  });

  it("approved on its own page, the letter is not queued", async () => {
    const c = await y.child("Alone");
    await y.approve(await y.answer(c, "Alone"));
    expect((await y.rowOf(c)).mailQueuedAt).toBeNull();
  });

  it("KG 2 goes to Grade 1 at Raiz Learning Centre under the same number", async () => {
    const c = await y.child("Reem", { institutionId: RZG, gradeId: await gradeId("KG-2"), dob: "2021-05-01" });
    const was = await person(c);
    const form = await y.answer(c, "Reem");
    expect(await listed(form)).toMatchObject({ flags: [] });
    expect((await approveMany(OFFICER, [form])).approved).toBe(1);
    expect((await y.nextPlace(c))!).toMatchObject({ institutionId: RLC, gradeId: await gradeId("GRADE-1", RLC) });
    expect((await view(form)).result!.totals.year).toBe(1400); // the re-registration rate there, no registration fee
    expect((await person(c)).admissionNo).toBe(was.admissionNo);
    expect((await y.place(c)).status).toBe("approved");
  });

  it("one with something to check is refused among many, and approved on its own page", async () => {
    const c = await y.child("Checked");
    const form = await y.answer(c, "Checked");
    // the grade of this year was corrected after the answer (with its plan, as `correctApplication` does): the child goes
    // to Grade 7 now, the form says 8
    const six = await gradeId("GRADE-6");
    await db().execute(sql`with p as (update fee_plan set grade_id = ${six} where id = ${(await y.place(c)).feePlanId})
      update enrolment set grade_id = ${six} where id = ${c.enrolmentId}`);
    await db().update(student).set({ photoPath: null }).where(eq(student.id, c.studentId));
    expect((await listed(form)).flags).toEqual(["photo_missing", "place_moved"]);
    const { approved, refused } = await approveMany(OFFICER, [form]);
    expect(approved).toBe(0);
    expect(refused[0]!.message).toBe("Photo missing, This year changed. Open the form to approve it.");
    await y.approve(form);
    expect((await y.nextPlace(c))!.status).toBe("approved");
  });

  it("a child who left this year after the answer is not approved among many", async () => {
    const c = await y.child("Gone");
    const form = await y.answer(c, "Gone");
    await y.status(c.enrolmentId, "withdrawn", AUTUMN);
    expect((await listed(form)).flags).toEqual(["place_moved"]);
    expect((await approveMany(OFFICER, [form])).approved).toBe(0);
    expect((await person(c)).status).toBe("withdrawn");
  });
});

describe("what an approved answer writes on the record (gap 7)", () => {
  it("only the sections the parent changed: what the office saved since stays", async () => {
    const c = await y.child("Sara");
    await db().update(student).set({ healthAllergies: "Peanuts", healthConditions: "Asthma" }).where(eq(student.id, c.studentId)); // prettier-ignore
    const form = await y.answer(c, "Sara", { healthConditions: "Asthma", healthAllergies: "" });
    expect((await y.rowOf(c)).changed).toEqual(["health"]);
    await db()
      .update(guardian)
      .set({ mobile: "+971500000777" })
      .where(eq(guardian.id, (await father(c)).id));
    await y.approve(form);
    expect(await person(c)).toMatchObject({ healthConditions: "Asthma", healthAllergies: null }); // emptied, and so written
    expect((await father(c)).mobile).toBe("+971500000777");
  });

  it("a new login email moves the family's, and never parts brothers and sisters", async () => {
    const [bela, ziad] = [await y.child("Bela"), await y.child("Ziad", { house: "Bela", dob: "2016-06-06" })];
    const forms = [await y.answer(bela, "Moved"), await y.answer(ziad, "Bela")];
    await y.approve(forms[0]!);
    await y.approve(forms[1]!); // sent with the old email, which it did not change
    expect((await person(bela)).familyId).toBe(bela.familyId);
    expect((await person(ziad)).familyId).toBe(bela.familyId);
    expect((await y.familyRow(bela)).loginEmail).toBe(y.at("Moved"));
  });

  it("leaves the login the office moved since, and a parent added since, when only a number changed", async () => {
    const c = await y.child("Nadia", { motherName: "" });
    const form = await y.answer(c, "Nadia", { fatherMobile: "+971 50 000 0333" });
    expect((await y.rowOf(c)).changed).toEqual(["contacts"]);
    await db()
      .update(family)
      .set({ loginEmail: y.at("Office") })
      .where(eq(family.id, c.familyId));
    const mother = { fullName: "Fictional Mother", mobile: "+971500000444" };
    await db()
      .insert(guardian)
      .values({ familyId: c.familyId, relation: "mother", ...mother });
    await y.approve(form);
    expect((await y.familyRow(c)).loginEmail).toBe(y.at("Office"));
    expect((await father(c)).mobile).toBe("+971500000333");
    const [kept] = (await db().select().from(guardian).where(eq(guardian.familyId, c.familyId))).filter((g) => g.relation === "mother"); // prettier-ignore
    expect(kept).toMatchObject(mother);
  });

  it("refuses an email that became another family's meanwhile, with nothing written", async () => {
    const c = await y.child("Late");
    const form = await y.answer(c, "Wanted");
    const other = await y.child("Wanted");
    expect(code(await approveApplication(OFFICER, form))).toBe("email_taken");
    expect(await y.nextPlace(c)).toBeUndefined();
    expect((await y.familyRow(other)).loginEmail).toBe(y.at("Wanted"));
  });

  it("holds the new home and puts its pin on next year's place", async () => {
    const c = await y.child("Moves");
    const form = await y.answer(c, "Moves", { villaDetails: "Villa 40", transportOptIn: "yes", pinLat: "24.4", pinLng: "54.6" }); // prettier-ignore
    await y.approve(form);
    const e = (await y.nextPlace(c))!;
    expect(e).toMatchObject({ transportOptIn: true, pickupPoint: "Villa 40", pinLat: 24.4, pinLng: 54.6, pinVerifiedAt: null }); // prettier-ignore
    expect((await y.familyRow(c)).villaDetails).toBe("Villa 1");
    expect((await y.rowOf(c)).heldAddress).toBe("Villa 40");
    expect((await y.place(c)).pinLat).toBeNull();
    expect(JSON.stringify((await letterOf(e.id)).snapshot as LetterSnapshot)).toContain("VILLA 40");
  });

  it("this year's pin goes on, still verified, when neither the area nor the point changed", async () => {
    const c = await y.child("Rides", { transportOptIn: "yes" });
    const pin = { pinLat: 24.1, pinLng: 54.1, pinPlacedAt: new Date(), pinVerifiedAt: new Date(), pinVerifiedBy: OFFICER }; // prettier-ignore
    await db().update(enrolment).set(pin).where(eq(enrolment.id, c.enrolmentId));
    await y.approve(await y.answer(c, "Rides", { transportOptIn: "yes" }));
    expect((await y.nextPlace(c))!).toMatchObject(pin);

    const d = await y.child("Point", { transportOptIn: "yes" });
    await db().update(enrolment).set(pin).where(eq(enrolment.id, d.enrolmentId));
    await y.approve(await y.answer(d, "Point", { transportOptIn: "yes", pickupPoint: "At the mosque" }));
    expect((await y.nextPlace(d))!).toMatchObject({ pinLat: null, pinVerifiedAt: null });
  });
});

describe("the office on an answer's own page (screen 5)", () => {
  const save = async (form: string, patch: Record<string, unknown>) =>
    saveApplicationSection(OFFICER, form, { version: (await formRow(form)).version, ...patch });

  it("what it corrects counts as changed, and a corrected address is held", async () => {
    const c = await y.child("Fixed");
    const form = await y.answer(c, "Fixed");
    expect(await save(form, { villaDetails: "Villa 9", fatherMobile: "+971500000888" })).toEqual({ ok: true });
    expect(await y.rowOf(c)).toMatchObject({ changed: ["contacts", "home"], heldAddress: "Villa 9" });
    await y.approve(form);
    expect((await father(c)).mobile).toBe("+971500000888");
    expect((await y.familyRow(c)).villaDetails).toBe("Villa 1");
  });

  it("a name is the record's and the number is the child's for life: both are refused there", async () => {
    const c = await y.child("Named");
    const form = await y.answer(c, "Named");
    expect(await save(form, { studentName: "Someone Else" })).toMatchObject({
      ok: false,
      error: { code: "invalid", fields: { studentName: expect.stringContaining("student's page") } },
    });
    const a = await formRow(form);
    const confirm = { version: a.version, gradeId: a.gradeId, admissionType: a.admissionType, admissionNo: "RZ-2027-999", admissionDate: START }; // prettier-ignore
    expect(await confirmApplication(OFFICER, form, confirm, "unlock")).toMatchObject({
      ok: false,
      error: { code: "invalid", fields: { admissionNo: expect.stringContaining("keeps the admission number") } },
    });
    // a name corrected on the record since does not make the form look like another child's
    await db()
      .update(student)
      .set({ fullName: `Renamed ${TAG}` })
      .where(eq(student.id, c.studentId));
    await y.approve(form);
    expect((await person(c)).fullName).toBe(`Renamed ${TAG}`);
  });

  it("an answer taken back is no duplicate of the next one", async () => {
    const c = await y.child("Again");
    const first = await y.answer(c, "Again");
    await db().transaction(async (tx) => {
      const { application } = await import("@/lib/db/schema");
      await tx.update(application).set({ status: "rejected", rejectionReason: "Not coming back" }).where(eq(application.id, first)); // prettier-ignore
      await tx.delete(reRegistration).where(eq(reRegistration.studentId, c.studentId));
    });
    const second = await y.answer(c, "Again");
    expect(second).not.toBe(first);
    expect((await listed(second)).flags).toEqual([]);
  });
});

it("the families of these tests are the ones they made", async () => {
  expect(
    await db()
      .select()
      .from(family)
      .where(eq(family.loginEmail, y.at("Moved"))),
  ).toHaveLength(1);
});
