// Stage 5 task 5.3 (C2; Q7, Q22, Q43): next year's 10% follows the brother or sister, whichever is approved first and
// at either institution, and a place given up before its year began loses its one-time fees.
import "./setup";
import { and, asc, desc, eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db/client";
import { leftBalance, studentFees } from "@/lib/db/collection";
import { latestDocument } from "@/lib/db/documents";
import { loadPlan } from "@/lib/db/fee-plan";
import { application, discount, enrolment, family, feeChangeNote, feePlanLine, student } from "@/lib/db/schema";
import type { AuthUser } from "@/lib/authz";
import type { LetterSnapshot } from "@/lib/documents/letter";
import { computeFeePlan } from "@/lib/fees";
import { approveMany } from "@/lib/workflows/approve";
import type { Child } from "./family-portal";
import { gradeId, OFFICER, RLC, row as formRow, RZG, waiterFor } from "./forms";
import { insertPayment } from "./money";
import { AUTUMN, nextYear } from "./next-year";
import { rolesFor } from "./users";

const TAG = `s5sib-${Date.now()}`;
const y = nextYear(TAG);
beforeAll(() => y.setup(), 60_000);
afterAll(() => y.cleanup(), 60_000);

/** An elder and a younger of one family; the younger has the 10% this year. */
async function pair(house: string, over: Record<string, unknown> = {}) {
  const elder = await y.child(`${house}Elder`, { house, dob: "2014-01-01" });
  const younger = await y.child(`${house}Young`, { house, dob: "2016-06-06", ...over });
  await y.discounted(younger);
  return { elder, younger };
}
const has = async (planId: string) =>
  (
    await db()
      .select()
      .from(discount)
      .where(and(eq(discount.feePlanId, planId), eq(discount.kind, "sibling")))
  ).length;
/** What the year of a place costs: 1,400 as it stands (tuition 900, books 500), 1,310 with the 10% off tuition. */
const costs = async (e: typeof enrolment.$inferSelect) =>
  computeFeePlan(
    (await loadPlan(db(), { ...e, admissionType: "new", areaId: e.areaId ?? "" }, { structure: false })).input!,
  ).totals.year;
const nextCosts = async (c: Child) => costs((await y.nextPlace(c))!);
const notes = async (enrolmentId: string) =>
  (
    await db()
      .select()
      .from(feeChangeNote)
      .where(eq(feeChangeNote.enrolmentId, enrolmentId))
      .orderBy(asc(feeChangeNote.createdAt))
  ).map((n) => n.summary);
const letter = async (enrolmentId: string) => (await latestDocument(db(), enrolmentId, "admission_letter"))!;

describe("the 10% of next year (C2)", () => {
  it("is given by the approval of the elder, before the younger's own", async () => {
    const { elder, younger } = await pair("Adams");
    const [first, second] = [await y.answer(elder, "Adams"), await y.answer(younger, "Adams")];
    expect(await formRow(second)).toMatchObject({ siblingClaimed: true, siblingVerdict: null });
    // alone among many it waits for the elder's; together the elder goes first, whatever the order chosen
    expect((await approveMany(OFFICER, [second])).refused[0]!.message).toContain("brother's or sister's form first");
    expect((await approveMany(OFFICER, [second, first])).approved).toBe(2);
    expect(await formRow(second)).toMatchObject({ siblingVerdict: "verified", siblingStudentId: elder.studentId });
    expect(await nextCosts(younger)).toBe(1310);
    expect(await nextCosts(elder)).toBe(1400); // the elder never had it
    expect((await letter((await y.nextPlace(younger))!.id)).version).toBe(1); // printed once, with the discount
  });

  it("comes by itself when the younger was approved first", async () => {
    const { elder, younger } = await pair("Baker");
    const [first, second] = [await y.answer(elder, "Baker"), await y.answer(younger, "Baker")];
    await y.approve(second);
    const e = (await y.nextPlace(younger))!;
    expect(await costs(e)).toBe(1400);
    await y.approve(first);
    expect(await costs(e)).toBe(1310);
    expect((await notes(e.id))[0]).toMatch(/^Sibling discount given: BakerElder has a place for 2028/);
    expect(await letter(e.id)).toMatchObject({ version: 2 }); // nothing paid yet: the letter is priced again
  });

  it("is verified at once when the elder has the place already", async () => {
    const { elder, younger } = await pair("Clark");
    await y.approve(await y.answer(elder, "Clark"));
    const form = await y.answer(younger, "Clark");
    expect(await formRow(form)).toMatchObject({ siblingVerdict: "verified", siblingStudentId: elder.studentId });
  });

  it("goes when the elder's next year is given up, and comes back with it; this year's stays", async () => {
    const { elder, younger } = await pair("Dixon");
    for (const c of [elder, younger]) await y.approve(await y.answer(c, "Dixon"));
    const e = (await y.nextPlace(younger))!;
    const given = (await y.nextPlace(elder))!.id;
    expect(await costs(e)).toBe(1310);

    await y.status(given, "withdrawn", AUTUMN);
    expect(await costs(e)).toBe(1400);
    expect((await notes(e.id)).at(-1)).toMatch(/^Sibling discount taken off: no brother or sister has a place/);
    expect(await has((await y.place(younger)).feePlanId)).toBe(1);
    // given up alone, it is the answer "Not coming back", and the elder is still at school this year (gap 4)
    expect(await y.rowOf(elder)).toMatchObject({ answer: "not_coming_back", reason: "Moving to another city" });
    expect((await y.place(elder)).status).toBe("approved");

    await y.status(given, "approved", AUTUMN);
    expect(await costs(e)).toBe(1310);
    expect(await y.rowOf(elder)).toMatchObject({ answer: "re_register", reason: null });
  });

  it("an answer that waits is looked at again when the place that verified it is given up", async () => {
    const { elder, younger } = await pair("Evans");
    await y.approve(await y.answer(elder, "Evans"));
    const form = await y.answer(younger, "Evans");
    await y.status((await y.nextPlace(elder))!.id, "withdrawn", AUTUMN);
    expect(await formRow(form)).toMatchObject({ siblingVerdict: null, siblingStudentId: elder.studentId });
    expect((await approveMany(OFFICER, [form])).refused[0]!.message).toContain("Sibling to verify");
  });

  it("one the office verified on a waiting answer, of another family, is found again on their return", async () => {
    const elder = await y.child("OwensElder", { house: "OwensOne", dob: "2014-01-01" });
    const younger = await y.child("OwensYoung", { house: "OwensTwo", dob: "2016-06-06" });
    await y.discounted(younger);
    await y.approve(await y.answer(elder, "OwensOne"));
    const form = await y.answer(younger, "OwensTwo");
    const { setSiblingVerdict } = await import("@/lib/workflows/review");
    const siblingAdmissionNo = (await db().select().from(student).where(eq(student.id, elder.studentId)))[0]!.admissionNo; // prettier-ignore
    expect((await setSiblingVerdict(OFFICER, form, { verdict: "verified", siblingAdmissionNo })).ok).toBe(true);
    const given = (await y.nextPlace(elder))!.id;
    await y.status(given, "withdrawn", AUTUMN);
    expect((await formRow(form)).siblingVerdict).toBeNull();
    await y.status(given, "approved", AUTUMN);
    expect(await formRow(form)).toMatchObject({ siblingVerdict: "verified", siblingStudentId: elder.studentId });
    // and once more, after the younger was approved without it
    await y.status(given, "withdrawn", AUTUMN);
    await y.approve(form);
    expect(await nextCosts(younger)).toBe(1400);
    await y.status(given, "approved", AUTUMN);
    expect(await nextCosts(younger)).toBe(1310);
  });

  it("after a payment it changes with a fee note, and the letter keeps its fees", async () => {
    const { elder, younger } = await pair("Fisher");
    for (const c of [elder, younger]) await y.approve(await y.answer(c, "Fisher"));
    const e = (await y.nextPlace(younger))!;
    const fees = ((await letter(e.id)).snapshot as LetterSnapshot).fees;
    const pay = (amount: number, no: string) =>
      insertPayment({
        enrolmentId: e.id,
        institutionId: e.institutionId,
        academicYearId: e.academicYearId,
        amount,
        receivedOn: "2026-12-01",
        mode: "pos",
        reference: "POS-1",
        receiptNo: `${TAG}-${no}`,
        beforeVatFils: 0,
        vatFils: amount * 100,
        createdBy: OFFICER,
      });
    await pay(100, "next");
    await y.status((await y.nextPlace(elder))!.id, "withdrawn", AUTUMN);
    expect(await costs(e)).toBe(1400);
    expect(await notes(e.id)).toHaveLength(1);
    expect(((await letter(e.id)).snapshot as LetterSnapshot).fees).toEqual(fees);
    // the year paid in full, then the discount comes back: the difference is overpaid, like any other
    await pay(1300, "rest");
    expect(await leftBalance(e.id)).toBe(0);
    await y.status((await y.nextPlace(elder))!.id, "approved", AUTUMN);
    expect(await costs(e)).toBe(1310);
    expect(await notes(e.id)).toHaveLength(2);
    expect(await leftBalance(e.id)).toBe(-90);
  });

  it("counts a brother at the other institution (Q22)", async () => {
    const elder = await y.child("GrantElder", { house: "Grant", dob: "2014-01-01" });
    const younger = await y.child("GrantYoung", { house: "Grant", institutionId: RZG, dob: "2022-05-01" });
    await y.discounted(younger);
    await y.approve(await y.answer(younger, "Grant", {}, RZG));
    expect((await y.nextPlace(younger))!).toMatchObject({ institutionId: RZG, gradeId: await gradeId("KG-2") });
    expect(await nextCosts(younger)).toBe(1400);
    await y.approve(await y.answer(elder, "Grant"));
    expect((await y.nextPlace(elder))!.institutionId).toBe(RLC);
    expect(await nextCosts(younger)).toBe(1310);
    await y.status((await y.nextPlace(elder))!.id, "withdrawn", AUTUMN);
    expect(await nextCosts(younger)).toBe(1400);
  });

  it("a third child keeps it while another brother or sister has a place", async () => {
    const { elder, younger } = await pair("Hughes");
    const third = await y.child("HughesThird", { house: "Hughes", dob: "2017-07-07" });
    for (const c of [elder, third, younger]) await y.approve(await y.answer(c, "Hughes"));
    expect(await nextCosts(younger)).toBe(1310);
    await y.status((await y.nextPlace(elder))!.id, "withdrawn", AUTUMN);
    expect(await nextCosts(younger)).toBe(1310);
  });

  it("an elder who leaves during a year takes it off the years to come only (requirements §5)", async () => {
    const { elder, younger } = await pair("Irwin");
    for (const c of [elder, younger]) await y.approve(await y.answer(c, "Irwin"));
    await y.status(elder.enrolmentId, "withdrawn", AUTUMN);
    expect((await y.nextPlace(elder))!.status).toBe("withdrawn");
    expect(await nextCosts(younger)).toBe(1400);
    expect(await has((await y.place(younger)).feePlanId)).toBe(1);
    // who leaves now has answered nothing new
    expect((await y.rowOf(elder)).answer).toBe("re_register");
  });

  it("follows a brother of another family whom the office verified this year", async () => {
    const elder = await y.child("KingElder", { house: "KingOne", dob: "2014-01-01" });
    const younger = await y.child("KingYoung", { house: "KingTwo", dob: "2016-06-06" });
    await y.discounted(younger);
    const [e] = await db().select().from(enrolment).where(eq(enrolment.id, younger.enrolmentId));
    await db()
      .update(application)
      .set({ siblingVerdict: "verified", siblingStudentId: elder.studentId })
      .where(eq(application.id, e!.applicationId!));
    for (const [c, house] of [
      [elder, "KingOne"],
      [younger, "KingTwo"],
    ] as const)
      await y.approve(await y.answer(c, house));
    expect(await nextCosts(younger)).toBe(1310);
    await y.status((await y.nextPlace(elder))!.id, "withdrawn", AUTUMN);
    expect(await nextCosts(younger)).toBe(1400);
  });

  it("is not missed when a brother of another family is approved at the same moment", async () => {
    const elder = await y.child("NobleElder", { house: "NobleOne", dob: "2014-01-01" });
    const younger = await y.child("NobleYoung", { house: "NobleTwo", dob: "2016-06-06" });
    await y.discounted(younger);
    const [e] = await db().select().from(enrolment).where(eq(enrolment.id, younger.enrolmentId));
    await db()
      .update(application)
      .set({ siblingVerdict: "verified", siblingStudentId: elder.studentId })
      .where(eq(application.id, e!.applicationId!));
    const forms = [await y.answer(elder, "NobleOne"), await y.answer(younger, "NobleTwo")];
    await Promise.all(forms.map((id) => y.approve(id)));
    expect(await nextCosts(younger)).toBe(1310);
  });

  it("one checked by hand keeps it through its own approval, and loses it when a brother gives up", async () => {
    const { elder, younger } = await pair("Lewis");
    const form = await y.answer(younger, "Lewis");
    const { setSiblingVerdict } = await import("@/lib/workflows/review");
    expect((await setSiblingVerdict(OFFICER, form, { verdict: "verified", siblingAdmissionNo: null })).ok).toBe(true);
    await y.approve(form);
    expect(await nextCosts(younger)).toBe(1310);
    await y.approve(await y.answer(elder, "Lewis"));
    await y.status((await y.nextPlace(elder))!.id, "withdrawn", AUTUMN);
    expect(await nextCosts(younger)).toBe(1400);
  });

  it("is not kept by an approval that waited while the elder gave up", async () => {
    const { elder, younger } = await pair("Mason");
    await y.approve(await y.answer(elder, "Mason"));
    const form = await y.answer(younger, "Mason");
    const given = (await y.nextPlace(elder))!;
    let approval: Promise<unknown> | undefined;
    await db().transaction(async (tx) => {
      // as the withdrawal holds it: the approval has read the elder's place and waits for the family
      await tx.select().from(family).where(eq(family.id, elder.familyId)).for("no key update");
      approval = y.approve(form);
      expect(await waiterFor(sql`locktype in ('transactionid', 'tuple')`)).not.toBeNull();
      await tx
        .update(enrolment)
        .set({ status: "withdrawn", statusReason: "Moving", statusEffectiveDate: AUTUMN })
        .where(eq(enrolment.id, given.id));
    });
    await approval;
    expect(await nextCosts(younger)).toBe(1400);
  });

  it("one the office said is not eligible never gets it", async () => {
    const { elder, younger } = await pair("Jones");
    const form = await y.answer(younger, "Jones");
    const { setSiblingVerdict } = await import("@/lib/workflows/review");
    expect((await setSiblingVerdict(OFFICER, form, { verdict: "not_eligible", siblingAdmissionNo: null })).ok).toBe(true); // prettier-ignore
    await y.approve(form);
    await y.approve(await y.answer(elder, "Jones"));
    expect(await nextCosts(younger)).toBe(1400);
  });
});

describe("a place given up before its year begins (Q43 A, gap 25)", () => {
  const officer: AuthUser = {
    id: OFFICER,
    ...rolesFor("admission_officer", [RLC]),
    isActive: true,
    institutionIds: [RLC],
  };
  const once = async (c: Child) =>
    await db()
      .select({ label: feePlanLine.label, off: feePlanLine.isRemoved, mark: feePlanLine.untickedMask })
      .from(feePlanLine)
      .where(and(eq(feePlanLine.feePlanId, (await y.place(c)).feePlanId), eq(feePlanLine.chargeBasis, "one_time")))
      .orderBy(asc(feePlanLine.sortOrder));

  it("owes the registration fee only, and what was paid shows as overpaid; a return charges them again", async () => {
    const c = await y.child("Kent"); // a new admission of 2027–2028, whose year begins on 1 April 2027
    const was = await costs(await y.place(c));
    await y.p.pay(c, 1000);
    await y.status(c.enrolmentId, "withdrawn", "2027-02-01");
    const lines = await once(c);
    expect(lines.filter((l) => !l.off).map((l) => l.label)).toEqual(["Registration fee"]);
    expect(lines.filter((l) => l.off).length).toBeGreaterThan(0);
    expect(await costs(await y.place(c))).toBe(200);
    expect((await notes(c.enrolmentId))[0]).toContain("all months unticked, one-time fees taken off");
    expect((await studentFees(officer, c.enrolmentId, "2027-02-02"))!.overpaid).toBe(800);

    await y.status(c.enrolmentId, "approved", "2027-03-01");
    expect((await once(c)).every((l) => !l.off && l.mark === null)).toBe(true);
    expect(await costs(await y.place(c))).toBe(was);
    expect((await notes(c.enrolmentId))[1]).toContain("one-time fees charged again");
  });

  it("a one-time fee the office had removed itself stays removed on a return", async () => {
    const c = await y.child("Lane");
    const plan = (await y.place(c)).feePlanId;
    const [books] = await db()
      .select()
      .from(feePlanLine)
      .where(
        and(eq(feePlanLine.feePlanId, plan), eq(feePlanLine.chargeBasis, "one_time"), eq(feePlanLine.isRemoved, false)),
      ) // prettier-ignore
      .orderBy(desc(feePlanLine.sortOrder)) // not the registration fee, which a withdrawal never takes off
      .limit(1);
    expect(books!.label).not.toContain("Registration");
    await db().update(feePlanLine).set({ isRemoved: true }).where(eq(feePlanLine.id, books!.id));
    await y.status(c.enrolmentId, "withdrawn", "2027-02-01");
    await y.status(c.enrolmentId, "approved", "2027-03-01");
    const [after] = await db().select().from(feePlanLine).where(eq(feePlanLine.id, books!.id));
    expect(after!.isRemoved).toBe(true);
  });

  it("once the year has begun they stay", async () => {
    const c = await y.child("Moss");
    await y.status(c.enrolmentId, "withdrawn", "2027-04-01");
    expect((await once(c)).every((l) => !l.off)).toBe(true);
  });
});
