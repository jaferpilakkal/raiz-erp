import "./setup";
import { and, eq, inArray, sql } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db/client";
import { today } from "@/lib/db/applications";
import { getReview, suggestAdmissionNo } from "@/lib/db/review";
import { withActor } from "@/lib/db/with-actor";
import { feeFingerprint } from "@/lib/applications/fee-plan";
import {
  academicYear,
  application,
  area,
  division,
  document,
  enrolment,
  family,
  feePlan,
  feePlanLine,
  familyRequest,
  feeTypeAmount,
  guardian,
  student,
  transportRate,
  tuitionRate,
} from "@/lib/db/schema";
import { allocateDivision } from "@/lib/workflows/divisions";
import { aprilYear } from "@/tests/factories";
import { joinFamily } from "@/lib/workflows/family/family";
import { answerRequest } from "@/lib/workflows/family/requests";
import { waitingChanges } from "@/lib/db/families";
import { authUserFor } from "./users";
import { approveApplication, approveMany, type ApproveResult } from "@/lib/workflows/approve";
import { saveOfficerDiscount } from "@/lib/workflows/fees";
import { lockAdmissionNo } from "@/lib/workflows/form";
import { confirmApplication, setSiblingVerdict } from "@/lib/workflows/review";
import {
  areaId,
  broken,
  code,
  dropDivisions,
  fixtures,
  gradeId,
  JUNIOR,
  OFFICER,
  OLD_YEAR,
  RLC,
  row,
  RZG,
  view,
  waiterFor,
  YEAR,
  YEAR_RZG,
} from "./forms";
import { newFamily } from "./family";

const TAG = `m5appr-${Date.now()}`;
const COORD = "cccccccc-cccc-4ccc-8ccc-cccccccccccc"; // Raiz Learning Centre coordinator
const f = fixtures(TAG);
const made = { year: "", division: "" };
afterAll(async () => {
  await f.cleanup(); // enrolments first: they reference the year and the division
  if (made.division) await dropDivisions([made.division]);
  if (!made.year) return;
  await db().delete(tuitionRate).where(eq(tuitionRate.academicYearId, made.year));
  await db().delete(transportRate).where(eq(transportRate.academicYearId, made.year));
  await db().delete(academicYear).where(eq(academicYear.id, made.year));
});

const enrolmentsOf = (id: string) => db().select().from(enrolment).where(eq(enrolment.applicationId, id));
const familyRow = async (id: string) => (await db().select().from(family).where(eq(family.id, id)))[0]!;
const createdFrom = (id: string) => db().select().from(student).where(eq(student.createdFromApplicationId, id));
/** A pupil already at Raiz, made directly for one test (students otherwise come only from approval). */
async function existingPupil(over: Partial<typeof student.$inferInsert> = {}) {
  const [s] = await db()
    .insert(student)
    .values({
      familyId: await newFamily(),
      admissionNo: `RZ-1999-${String(f.students.length + 1).padStart(3, "0")}${Date.now() % 1000}`,
      fullName: `${TAG} Pupil ${f.students.length}`,
      dob: "2010-01-01",
      gender: "boy",
      ...over,
    })
    .returning();
  f.students.push(s.id);
  return s;
}
const withPhoto = (id: string) =>
  db()
    .update(application)
    .set({ photoPath: `applications/${id}/photo.jpg` })
    .where(eq(application.id, id));

/** The transaction-level advisory lock `lockAdmissionNo` takes: its key's low 32 bits are the lock's objid. */
const numberLock = (no: string) =>
  sql`locktype = 'advisory' and objid::bigint = (hashtext(${`admission_no:${no}`})::bigint & 4294967295)`;

describe("approveApplication (data-model §6)", () => {
  it("creates the student, both guardians, the enrolment and a frozen plan; the form is Approved", async () => {
    const id = await f.submit({ transportOptIn: "yes", siblingClaimed: "yes", mobile: "+971 50 111 2222" });
    const no = await f.confirm(id);
    expect(
      code(await setSiblingVerdict(OFFICER, id, { verdict: "verified", siblingAdmissionNo: await f.elder() })),
    ).toBe("ok");
    const r = await approveApplication(OFFICER, id);
    expect(r.ok).toBe(true);

    const a = await row(id);
    expect(a).toMatchObject({ status: "approved", reviewedBy: OFFICER });
    expect(a.decidedAt).not.toBeNull();
    const [s] = await createdFrom(id);
    expect(s).toMatchObject({
      admissionNo: no,
      fullName: a.studentName,
      dob: a.dob,
      mobile: "+971501112222",
      status: "active",
      healthConditions: a.medicalInfo,
      healthAllergies: null,
      healthMedication: null,
      healthNotes: null,
    });
    expect(await familyRow(s.familyId)).toMatchObject({ loginEmail: a.email, villaDetails: "Villa 1" });
    const gs = await db().select().from(guardian).where(eq(guardian.familyId, s.familyId));
    expect(gs.map((g) => [g.relation, g.fullName]).sort()).toEqual([
      ["father", "Fictional Father"],
      ["mother", "Fictional Mother"],
    ]);
    const [e] = await enrolmentsOf(id);
    expect(e).toMatchObject({
      studentId: s.id,
      academicYearId: YEAR,
      institutionId: RLC,
      gradeId: a.gradeId,
      status: "approved",
      admissionType: "new",
      admissionDate: "2026-11-16",
      areaId: a.areaId,
      transportOptIn: true,
      transportUntil: null,
      pickupPoint: "Villa 1",
      feePlanId: a.feePlanId,
      approvedBy: OFFICER,
    });
    const v = await view(id);
    expect(v.plan).toMatchObject({ frozenAt: expect.any(Date), gradeId: a.gradeId, admissionType: "new" });
    expect(v.rows.map((l) => l.kind)).toEqual(["fee_type", "fee_type", "fee_type", "transport", "tuition"]);
    expect(v.discounts.map((d) => d.kind)).toEqual(["sibling"]);
    expect(v.result!.totals.year).toBe(200 + 600 + 350 + 3300 + 6120);
  });

  it("next year's form with another area leaves this year's enrolment, letter and OT card as they are (DR-07)", async () => {
    const child = { studentName: `${TAG} Mover`, transportOptIn: "yes", email: `${TAG}-mover@example.com` };
    const id = await f.submit(child);
    const no = await f.confirm(id);
    expect(code(await approveApplication(OFFICER, id))).toBe("ok");
    const [first] = await enrolmentsOf(id);
    const g7 = await gradeId("GRADE-7");
    const at = { institutionId: RLC, programId: JUNIOR, gradeId: g7 };
    [{ id: made.division }] = await db()
      .insert(division)
      .values({ ...at, academicYearId: YEAR, name: TAG, capacity: 25 })
      .returning({ id: division.id });
    await allocateDivision(COORD, { divisionId: made.division, enrolment: [first.id] });
    const now = async () => ({
      enrolment: (await enrolmentsOf(id))[0],
      documents: await db().select().from(document).where(eq(document.enrolmentId, first.id)).orderBy(document.id),
    });
    const before = await now();
    expect(before.documents.map((d) => d.kind).sort()).toEqual(["admission_letter", "id_card", "ot_card"]);

    const wathba = await areaId("Al Wathba");
    const dates = { label: "2028-2029", startDate: "2028-04-01", endDate: "2029-03-31" };
    [{ id: made.year }] = await db()
      .insert(academicYear)
      .values({ ...aprilYear, ...dates, institutionId: RLC })
      .returning({ id: academicYear.id });
    await db()
      .insert(tuitionRate)
      .values({ ...at, academicYearId: made.year, annualNew: 6800, annualRereg: 6800 });
    await db()
      .insert(transportRate)
      .values({ institutionId: RLC, academicYearId: made.year, areaId: wathba, monthlyFee: 380 });
    const again = await f.submit({
      ...child,
      admissionType: "re_registration",
      claimedAdmissionNo: no,
      areaId: wathba,
    });
    await db().update(application).set({ academicYearId: made.year }).where(eq(application.id, again));
    await f.confirm(again, no);
    expect(code(await approveApplication(OFFICER, again))).toBe("ok");

    expect((await enrolmentsOf(again))[0]).toMatchObject({ studentId: first.studentId, areaId: wathba });
    expect(await now()).toEqual(before);
    const [zone] = await db().select({ name: area.name }).from(area).where(eq(area.id, first.areaId!));
    expect(zone.name).toBe("Baniyas");
  });

  it("re-approving an approved form is refused and writes nothing", async () => {
    const id = await f.submit();
    await f.confirm(id);
    expect(code(await approveApplication(OFFICER, id))).toBe("ok");
    expect(await approveApplication(OFFICER, id)).toMatchObject({
      ok: false,
      error: { code: "closed", message: "This form is already approved." },
    });
    expect(await enrolmentsOf(id)).toHaveLength(1);
    expect(await createdFrom(id)).toHaveLength(1);
  });

  it("everything or nothing: a failure at the last step rolls back student, guardians, enrolment and freeze", async () => {
    const id = await f.submit();
    await f.confirm(id);
    expect(code(await saveOfficerDiscount(OFFICER, id, { version: 0, name: "Staff child", percent: 5, flat: 0 }))).toBe(
      "ok",
    );
    const planBefore = await view(id);
    // failure injection: the database refuses the form's move to Approved, the transaction's last write
    const fn = `m5_fail_${Date.now()}`;
    await db().execute(
      sql.raw(`create function ${fn}() returns trigger language plpgsql as $$ begin
        if new.status = 'approved' and new.id = '${id}' then raise exception 'injected failure'; end if;
        return new; end $$`),
    );
    await db().execute(
      sql.raw(`create trigger ${fn} before update on application for each row execute function ${fn}()`),
    );
    try {
      await expect(approveApplication(OFFICER, id)).rejects.toThrow();
    } finally {
      await db().execute(sql.raw(`drop trigger ${fn} on application`));
      await db().execute(sql.raw(`drop function ${fn}()`));
    }
    expect((await row(id)).status).toBe("submitted");
    expect(await createdFrom(id)).toEqual([]);
    expect(await enrolmentsOf(id)).toEqual([]);
    const planAfter = await view(id);
    expect(planAfter.plan!.frozenAt).toBeNull();
    expect(JSON.stringify([planAfter.plan, planAfter.rows, planAfter.discounts])).toBe(
      JSON.stringify([planBefore.plan, planBefore.rows, planBefore.discounts]),
    );
    // and with the failure gone, the same form approves
    expect(code(await approveApplication(OFFICER, id))).toBe("ok");
  });

  it("a form without a confirmed admission number cannot be approved", async () => {
    const id = await f.submit();
    expect(code(await approveApplication(OFFICER, id))).toBe("not_confirmed");
    expect((await row(id)).status).toBe("submitted");
  });

  it("re-checks the number rule: a number that reached a student since confirmation is refused, nothing written", async () => {
    const id = await f.submit();
    const no = await f.confirm(id);
    await existingPupil({ admissionNo: no }); // e.g. a carried-over pupil imported meanwhile
    expect(code(await approveApplication(OFFICER, id))).toBe("number_on_student");
    expect(await createdFrom(id)).toEqual([]);
    expect((await row(id)).feePlanId).toBeNull();
  });

  it("re-checks a chosen sibling: it needs a place in the form's school year, at either institution", async () => {
    const id = await f.submit({ siblingClaimed: "yes" });
    await f.confirm(id);
    const verdict = (siblingAdmissionNo: string) =>
      setSiblingVerdict(OFFICER, id, { verdict: "verified", siblingAdmissionNo });
    expect(code(await verdict(await f.elder(OLD_YEAR)))).toBe("sibling_inactive"); // last year's place only

    const no = await f.elder();
    expect(code(await verdict(no))).toBe("ok");
    const theirs = inArray(
      enrolment.studentId,
      db().select({ id: student.id }).from(student).where(eq(student.admissionNo, no)),
    );
    await db()
      .update(enrolment)
      .set({ status: "withdrawn", statusReason: "Left", statusEffectiveDate: "2027-05-01" })
      .where(theirs);
    expect(code(await approveApplication(OFFICER, id))).toBe("sibling_changed");

    expect(code(await verdict(await f.elder(YEAR_RZG)))).toBe("ok"); // the other institution, the year of the same name
    await db().update(application).set({ dob: "2011-01-01" }).where(eq(application.id, id)); // child older: still fine
    expect(code(await approveApplication(OFFICER, id))).toBe("ok");
  });

  it("a sibling verified by hand (no student chosen) is approved with the 10% discount", async () => {
    const id = await f.submit({ siblingClaimed: "yes" });
    await f.confirm(id);
    expect(code(await setSiblingVerdict(OFFICER, id, { verdict: "verified", siblingAdmissionNo: null }))).toBe("ok");
    expect(code(await approveApplication(OFFICER, id))).toBe("ok");
    expect((await view(id)).discounts.map((d) => d.kind)).toContain("sibling");
  });

  it("a re-registration links the pupil who holds the number: no second student, details from the form", async () => {
    const pupil = await existingPupil({ fullName: `${TAG} Linked`, dob: "2015-03-04", status: "withdrawn" });
    const id = await f.submit({
      admissionType: "re_registration",
      claimedAdmissionNo: pupil.admissionNo,
      studentName: `${TAG}  linked`, // same child: case and spacing aside
    });
    await f.confirm(id, pupil.admissionNo);
    expect(code(await approveApplication(OFFICER, id))).toBe("ok");
    expect(await createdFrom(id)).toEqual([]);
    const [s] = await db().select().from(student).where(eq(student.id, pupil.id));
    expect(s).toMatchObject({ status: "active", mobile: "+971500000000", fullName: `${TAG}  linked`, version: 2 });
    expect((await enrolmentsOf(id))[0].studentId).toBe(pupil.id);
    expect(await db().select().from(guardian).where(eq(guardian.familyId, s.familyId))).toHaveLength(2);
  });

  it("a re-registration's NIL keeps the Conditions the office has; a real answer replaces them, never the rest", async () => {
    for (const [answer, conditions] of [
      ["", "Asthma"],
      ["Epilepsy", "Epilepsy"],
    ] as const) {
      const name = `${TAG} Health ${conditions}`;
      const pupil = await existingPupil({ fullName: name, dob: "2015-03-04", status: "withdrawn" });
      await db()
        .update(student)
        .set({ healthConditions: "Asthma", healthAllergies: "Peanuts" })
        .where(eq(student.id, pupil.id));
      const id = await f.submit({
        admissionType: "re_registration",
        claimedAdmissionNo: pupil.admissionNo,
        studentName: name,
        medicalInfo: answer,
      });
      await f.confirm(id, pupil.admissionNo);
      expect(code(await approveApplication(OFFICER, id))).toBe("ok");
      const [s] = await db().select().from(student).where(eq(student.id, pupil.id));
      expect(s).toMatchObject({ healthConditions: conditions, healthAllergies: "Peanuts" });
    }
  });

  it('"Not this child?": a number that looks like another child\'s is linked only after an explicit tick', async () => {
    const other = await existingPupil({ fullName: `${TAG} Someone Else`, dob: "2013-01-01" });
    const id = await f.submit({ admissionType: "re_registration", claimedAdmissionNo: other.admissionNo });
    await f.confirm(id, other.admissionNo);
    const refused = await approveApplication(OFFICER, id);
    expect(refused).toMatchObject({ ok: false, error: { code: "confirm_link" } });
    expect(!refused.ok && refused.error.message).toContain(`${TAG} Someone Else`);
    expect(await enrolmentsOf(id)).toEqual([]);
    await withPhoto(id); // no open flags, so the number is what keeps it out of bulk approve
    const bulk = await approveMany(OFFICER, [id]);
    expect(bulk.approved).toBe(0);
    expect(bulk.refused[0].message).toContain("Open the form to approve it.");
    expect(bulk.refused[0].message).toContain("belongs to");
    expect(code(await approveApplication(OFFICER, id, { confirmLink: true }))).toBe("ok");
    const [s] = await db().select().from(student).where(eq(student.id, other.id));
    expect([s.fullName, s.dob]).toEqual([(await row(id)).studentName, "2015-03-04"]);
  });

  it("an alumnus who is re-registered keeps the number and is Active again from today (DR-63)", async () => {
    const pupil = await existingPupil({ fullName: `${TAG} Alumnus`, dob: "2015-03-04", status: "alumni" });
    const id = await f.submit({
      admissionType: "re_registration",
      claimedAdmissionNo: pupil.admissionNo,
      studentName: `${TAG} Alumnus`,
    });
    await f.confirm(id, pupil.admissionNo);
    expect(code(await approveApplication(OFFICER, id))).toBe("ok");
    expect((await enrolmentsOf(id))[0]!.studentId).toBe(pupil.id);
    const [s] = await db().select().from(student).where(eq(student.id, pupil.id));
    expect(s).toMatchObject({ status: "active", statusOn: today(), admissionNo: pupil.admissionNo });
  });

  it("a re-registration keeps the photo, Emirates ID, documents and parent details its new form leaves blank", async () => {
    const pupil = await existingPupil({
      fullName: `${TAG} Kept`,
      dob: "2015-03-04",
      photoPath: "applications/00000000-0000-4000-8000-000000000001/photo.jpg",
      emiratesId: "784-2015-1234567-1",
      emiratesIdValidTo: "2030-01-31",
      emiratesIdDocPath: "students/00000000-0000-4000-8000-000000000002/emiratesId-0a1b2c3d4e5f.pdf",
      passportDocPath: "students/00000000-0000-4000-8000-000000000002/passport-0a1b2c3d4e5f.pdf",
    });
    await db()
      .insert(guardian)
      .values({ familyId: pupil.familyId, relation: "father", fullName: "Old Father", mobile: "+971501234567" });
    const id = await f.submit({
      admissionType: "re_registration",
      claimedAdmissionNo: pupil.admissionNo,
      studentName: `${TAG} Kept`,
    });
    await f.confirm(id, pupil.admissionNo);
    // the new form sends a new Emirates ID document (ADR-038) and no passport
    const sent = `applications/${id}/emiratesId-0f0f0f0f0f0f.pdf`;
    await db().update(application).set({ emiratesIdDocPath: sent }).where(eq(application.id, id));
    const a = await row(id);
    expect([a.photoPath, a.emiratesId, a.fatherMobile, a.passportDocPath]).toEqual([null, null, null, null]);

    expect(code(await approveApplication(OFFICER, id))).toBe("ok");
    const [s] = await db().select().from(student).where(eq(student.id, pupil.id));
    expect(s).toMatchObject({
      photoPath: pupil.photoPath,
      emiratesId: "784-2015-1234567-1",
      emiratesIdValidTo: "2030-01-31",
      mobile: "+971500000000", // given on the new form, so refreshed
      emiratesIdDocPath: sent, // approval copies the form's documents
      passportDocPath: pupil.passportDocPath,
    });
    const [father] = await db()
      .select()
      .from(guardian)
      .where(and(eq(guardian.familyId, s.familyId), eq(guardian.relation, "father")));
    expect(father).toMatchObject({ fullName: "Fictional Father", mobile: "+971501234567" });
  });

  it("Approve refuses fees that changed since the page showed them: another save, or a fee structure change", async () => {
    const id = await f.submit();
    await f.confirm(id);
    const shown = { version: 0, fees: feeFingerprint((await view(id)).result!) };
    expect(code(await saveOfficerDiscount(OFFICER, id, { version: 0, name: "Staff child", percent: 5, flat: 0 }))).toBe(
      "ok",
    );
    expect(await approveApplication(OFFICER, id, { seen: shown })).toMatchObject({
      ok: false,
      error: { code: "stale" },
    });

    // Masters moves AED 100 from tuition to uniform: the year total stays, the letter's figures do not
    const other = await f.submit();
    await f.confirm(other);
    const before = (await view(other)).result!;
    const seen = { version: 0, fees: feeFingerprint(before) };
    const g = (await row(other)).gradeId;
    const [rate] = await db()
      .select()
      .from(tuitionRate)
      .where(and(eq(tuitionRate.academicYearId, YEAR), eq(tuitionRate.gradeId, g)));
    const uniform = before.lines.find((l) => l.label.startsWith("Uniform"))!;
    const [fta] = await db()
      .select()
      .from(feeTypeAmount)
      .where(and(eq(feeTypeAmount.feeTypeId, uniform.key), eq(feeTypeAmount.gradeId, g)));
    const setUniform = (amount: number) =>
      db()
        .update(feeTypeAmount)
        .set({ amount })
        .where(and(eq(feeTypeAmount.feeTypeId, uniform.key), eq(feeTypeAmount.gradeId, g)));
    await db()
      .update(tuitionRate)
      .set({ annualNew: rate.annualNew - 100 })
      .where(eq(tuitionRate.id, rate.id));
    await setUniform(fta.amount + 100);
    try {
      expect((await view(other)).result!.totals.year).toBe(before.totals.year);
      expect(code(await approveApplication(OFFICER, other, { seen }))).toBe("stale");
    } finally {
      await db().update(tuitionRate).set({ annualNew: rate.annualNew }).where(eq(tuitionRate.id, rate.id));
      await setUniform(fta.amount);
    }
    expect(await createdFrom(other)).toEqual([]);
    expect((await row(other)).status).toBe("submitted");
    expect(code(await approveApplication(OFFICER, other, { seen }))).toBe("ok");
  });

  it("freezes the fees it checked, even if Masters changes them in the same moment", async () => {
    const id = await f.submit();
    await f.confirm(id);
    const shown = (await view(id)).result!;
    const g = (await row(id)).gradeId;
    const [rate] = await db()
      .select()
      .from(tuitionRate)
      .where(and(eq(tuitionRate.academicYearId, YEAR), eq(tuitionRate.gradeId, g)));
    // a Masters save landing after approval's check and before its freeze: fired, inside the approval, by the student
    // insert that sits between the two
    const fn = `m5_race_${Date.now()}`;
    await db().execute(
      sql.raw(`create function ${fn}() returns trigger language plpgsql as $$ begin
        update tuition_rate set annual_new = annual_new + 100 where id = '${rate.id}'; return new; end $$`),
    );
    await db().execute(
      sql.raw(`create trigger ${fn} after insert on student for each row
        when (new.created_from_application_id = '${id}') execute function ${fn}()`),
    );
    try {
      expect(code(await approveApplication(OFFICER, id, { seen: { version: 0, fees: feeFingerprint(shown) } }))).toBe(
        "ok",
      );
    } finally {
      await db().execute(sql.raw(`drop trigger ${fn} on student`));
      await db().execute(sql.raw(`drop function ${fn}()`));
      await db().update(tuitionRate).set({ annualNew: rate.annualNew }).where(eq(tuitionRate.id, rate.id));
    }
    const frozen = (await view(id)).result!;
    expect(frozen.lines.find((l) => l.kind === "tuition")!.amount).toBe(rate.annualNew);
    expect(feeFingerprint(frozen)).toBe(feeFingerprint(shown));
  });

  it("a grade without fees this year cannot be approved, and nothing is written", async () => {
    const g1 = await gradeId("GRADE-1");
    const [rate] = await db()
      .select()
      .from(tuitionRate)
      .where(and(eq(tuitionRate.academicYearId, YEAR), eq(tuitionRate.gradeId, g1)));
    const id = await f.submit({ gradeId: g1 });
    await f.confirm(id);
    await db().delete(tuitionRate).where(eq(tuitionRate.id, rate.id));
    try {
      expect((await view(id)).result).toBeNull();
      expect(code(await approveApplication(OFFICER, id))).toBe("no_fee_structure");
      expect(await createdFrom(id)).toEqual([]);
    } finally {
      await db().insert(tuitionRate).values(rate);
    }
  });
});

describe("the form and number locks (ADR-015, M4 hand-over)", () => {
  it("approve waits for the number's lock before it creates a student", async () => {
    const id = await f.submit();
    const no = await f.confirm(id);
    let approval!: Promise<ApproveResult>;
    await db().transaction(async (tx) => {
      await lockAdmissionNo(tx, no); // as a confirmation of the same number would
      approval = approveApplication(OFFICER, id);
      expect(await waiterFor(numberLock(no))).not.toBeNull();
      expect(await createdFrom(id)).toEqual([]);
    });
    expect(code(await approval)).toBe("ok");
  });

  it("confirm waits for the number's lock too", async () => {
    const id = await f.submit();
    const no = (await suggestAdmissionNo(YEAR, RLC))!;
    let confirmation!: Promise<string>;
    await db().transaction(async (tx) => {
      await lockAdmissionNo(tx, no); // as an approval of the same number would
      confirmation = f.confirm(id, no);
      expect(await waiterFor(numberLock(no))).not.toBeNull();
    });
    expect(await confirmation).toBe(no);
  });

  it("approve locks the form row first: it waits for another holder before it reads anything else", async () => {
    const id = await f.submit();
    await f.confirm(id);
    let approval!: Promise<ApproveResult>;
    await db().transaction(async (tx) => {
      await tx.select().from(application).where(eq(application.id, id)).for("update");
      const [{ x }] = await tx.execute<{ x: string }>(sql`select xid(pg_current_xact_id())::text as x`);
      approval = approveApplication(OFFICER, id);
      const pid = await waiterFor(sql`locktype = 'transactionid' and transactionid = ${x}::xid`);
      expect(pid).not.toBeNull();
      // without FOR UPDATE it would only block at its last write, after reading and writing students
      const [{ n }] = await tx.execute<{ n: number }>(
        sql`select count(*)::int as n from pg_locks where pid = ${pid} and relation = 'student'::regclass`,
      );
      expect(n).toBe(0);
    });
    expect(code(await approval)).toBe("ok");
  });

  it("concurrent confirm and approve of one number: exactly one form ends up holding it", async () => {
    for (let i = 0; i < 3; i++) {
      const [a, b] = [await f.submit(), await f.submit()];
      const no = await f.confirm(a);
      const bRow = await row(b);
      const [approved, confirmed] = await Promise.all([
        approveApplication(OFFICER, a),
        confirmApplication(
          OFFICER,
          b,
          {
            version: bRow.version,
            gradeId: bRow.gradeId,
            admissionType: "new",
            admissionNo: no,
            admissionDate: "2026-11-16",
          },
          "confirm",
        ),
      ]);
      expect(code(approved)).toBe("ok");
      expect(["number_taken", "number_on_student"]).toContain(code(confirmed));
      expect((await row(b)).admissionNo).toBeNull();
    }
  });
});

describe("bulk approve (screen 4, requirements §6 Q2)", () => {
  it("approves only confirmed forms without open flags, each on its own; the rest say why", async () => {
    const [ready, unconfirmed, noPhoto] = [await f.submit(), await f.submit(), await f.submit()];
    await f.confirm(ready);
    await f.confirm(noPhoto);
    await withPhoto(ready);
    await withPhoto(unconfirmed);
    const r = await approveMany(OFFICER, [noPhoto, unconfirmed, ready]);
    expect(r.approved).toBe(1);
    expect(r.refused.map((x) => x.message).sort()).toEqual([
      "Confirm the admission number and date on the Details tab first.",
      "Photo missing. Open the form to approve it.",
    ]);
    expect((await row(ready)).status).toBe("approved");
    expect((await row(noPhoto)).status).toBe("submitted");
    expect(await enrolmentsOf(noPhoto)).toEqual([]);
  });

  it("an unverified sibling claim keeps a form out of bulk approve", async () => {
    const id = await f.submit({ siblingClaimed: "yes" });
    await f.confirm(id);
    await withPhoto(id);
    expect((await approveMany(OFFICER, [id])).refused[0].message).toBe(
      "Sibling to verify. Open the form to approve it.",
    );
  });

  it("a possible duplicate stays out of bulk approve", async () => {
    const twin = { studentName: `Bulk Twin ${Date.now()}`, dob: "2019-09-09" };
    const [id] = [await f.submit(twin), await f.submit(twin)];
    await f.confirm(id);
    await withPhoto(id);
    expect(await approveMany(OFFICER, [id])).toMatchObject({
      approved: 0,
      refused: [{ message: "Possible duplicate. Open the form to approve it." }],
    });
  });

  it("two bulk approvals of the same forms at once approve each form once", async () => {
    const ids = [await f.submit(), await f.submit(), await f.submit()];
    for (const id of ids) {
      await f.confirm(id);
      await withPhoto(id);
    }
    const [x, y] = await Promise.all([approveMany(OFFICER, ids), approveMany(OFFICER, [...ids].reverse())]);
    expect(x.approved + y.approved).toBe(3);
    for (const id of ids) expect(await enrolmentsOf(id)).toHaveLength(1);
  });
});

describe("audit", () => {
  it("approval is recorded with the officer and reason approve on every table it writes", async () => {
    const id = await f.submit();
    await f.confirm(id);
    expect(code(await approveApplication(OFFICER, id))).toBe("ok");
    const [e] = await enrolmentsOf(id);
    const logged = await db().execute<{ table_name: string; actor_user_id: string; reason: string }>(
      sql`select distinct table_name, actor_user_id, reason from change_log
          where reason = 'approve' and (row_id = ${id} or row_id = ${e.id} or row_id = ${e.studentId}
            or row_id = ${e.feePlanId} or new->>'fee_plan_id' = ${e.feePlanId} or new->>'student_id' = ${e.studentId}
            or row_id = (select family_id from student where id = ${e.studentId})
            or new->>'family_id' = (select family_id::text from student where id = ${e.studentId}))`,
    );
    expect(logged.map((l) => l.table_name).sort()).toEqual([
      "application",
      "enrolment",
      "family",
      "fee_plan",
      "fee_plan_line",
      "guardian",
      "student",
    ]);
    expect(new Set(logged.map((l) => l.actor_user_id))).toEqual(new Set([OFFICER]));
    expect(await db().select().from(feePlanLine).where(eq(feePlanLine.feePlanId, e.feePlanId))).toHaveLength(4);
    expect((await db().select().from(feePlan).where(eq(feePlan.id, e.feePlanId)))[0].frozenAt).not.toBeNull();
  });
});

describe("plan integrity in the database (data-model, ADR-017)", () => {
  it("refuses a transport line without an area, a one-off with a standard amount, and another centre's plan", async () => {
    const id = await f.submit();
    await f.confirm(id);
    expect(code(await approveApplication(OFFICER, id))).toBe("ok");
    const [e] = await enrolmentsOf(id);
    const line = { feePlanId: e.feePlanId, label: "Crafted", amount: 10 };
    expect(
      await broken(
        db()
          .insert(feePlanLine)
          .values({ ...line, kind: "transport", chargeBasis: "monthly", standardAmount: 10 }),
      ),
    ).toBe("fee_plan_line_area");
    expect(
      await broken(
        db()
          .insert(feePlanLine)
          .values({ ...line, kind: "adhoc", chargeBasis: "one_time", term: 1, standardAmount: 10 }),
      ),
    ).toBe("fee_plan_line_standard");

    // a plan of Raiz Global for this year: the enrolment (Raiz Learning Centre) may not point at it
    const [other] = await db()
      .insert(feePlan)
      .values({ institutionId: RZG, academicYearId: YEAR_RZG, gradeId: await gradeId("KG-1"), admissionType: "new" })
      .returning();
    try {
      expect(await broken(db().update(enrolment).set({ feePlanId: other.id }).where(eq(enrolment.id, e.id)))).toBe(
        "enrolment_fee_plan_fk",
      );
    } finally {
      await db().delete(feePlan).where(eq(feePlan.id, other.id));
    }
  });
});

// Stage 4 task 1.3 (gap 1): approval joins the form's child to a family, or makes one.
describe("approval joins or makes the family", () => {
  const made: string[] = [];
  afterAll(async () => {
    await f.cleanup(); // enrolments first: they reference the divisions
    await dropDivisions(made);
  });
  const mail = (name: string) => `${TAG}-${name}@example.com`;

  /** A form approved: the child, their family and their enrolment. */
  async function approved(over: Record<string, unknown>, number?: string) {
    const id = await f.submit(over);
    const [year, institution] = over.institutionId === RZG ? [YEAR_RZG, RZG] : [YEAR, RLC];
    await f.confirm(id, number ?? (await suggestAdmissionNo(year!, institution!))!);
    expect(code(await approveApplication(OFFICER, id))).toBe("ok");
    const [e] = await enrolmentsOf(id);
    const [s] = await db().select().from(student).where(eq(student.id, e.studentId));
    return { id, e, s, family: await familyRow(s.familyId) };
  }
  const kg = async () => ({ institutionId: RZG, gradeId: await gradeId("KG-1") });
  const parentsOf = async (familyId: string) =>
    (await db().select().from(guardian).where(eq(guardian.familyId, familyId)))
      .map((g) => [g.relation, g.fullName, g.mobile])
      .sort();
  /** The cards come with a division. */
  async function allocated(c: Awaited<ReturnType<typeof approved>>) {
    const { institutionId, programId, gradeId: grade, academicYearId } = c.e;
    const [d] = await db()
      .insert(division)
      .values({ institutionId, programId, gradeId: grade, academicYearId, name: `${TAG} ${made.length}`, capacity: 5 })
      .returning({ id: division.id });
    made.push(d!.id);
    await allocateDivision(COORD, { divisionId: d!.id, enrolment: [c.e.id] });
  }
  const versions = async (enrolmentId: string) =>
    (await db().select().from(document).where(eq(document.enrolmentId, enrolmentId)))
      .map((d) => `${d.kind} ${d.version}`)
      .sort();

  it("brothers and sisters of one email, whatever its case, are one family at both institutions; another is not", async () => {
    const first = await approved({ ...(await kg()), email: mail("one") });
    const second = await approved({ email: mail("one").toUpperCase() });
    expect(second.family.id).toBe(first.family.id);
    expect(second.family.loginEmail).toBe(mail("one").toLowerCase());
    expect((await parentsOf(first.family.id)).map((p) => p[0])).toEqual(["father", "mother"]);
    expect((await approved({ email: mail("other") })).family.id).not.toBe(first.family.id);
  });

  it("a verified sibling's family with another email is flagged until the emails agree, then the two are one family", async () => {
    const elder = await approved({ ...(await kg()), email: mail("elder") });
    const id = await f.submit({ email: mail("younger"), siblingClaimed: "yes" });
    await f.confirm(id);
    await withPhoto(id);
    const differs = async () => (await getReview(id))!.siblingEmail;
    expect(await differs()).toBe(false); // no sibling verified yet
    const siblingAdmissionNo = elder.s.admissionNo;
    expect(code(await setSiblingVerdict(OFFICER, id, { verdict: "verified", siblingAdmissionNo }))).toBe("ok");
    expect(await differs()).toBe(true);
    expect((await approveMany(OFFICER, [id])).refused[0]!.message).toBe(
      "Sibling's email differs. Open the form to approve it.",
    );

    // the parent wants one login: the officer corrects the email, in any case
    await db()
      .update(application)
      .set({ email: mail("elder").toUpperCase() })
      .where(eq(application.id, id));
    expect(await differs()).toBe(false);
    expect(await approveMany(OFFICER, [id])).toMatchObject({ approved: 1, refused: [] });
    expect((await createdFrom(id))[0]!.familyId).toBe(elder.family.id);
  });

  it("a flagged form is still approved one at a time, as a family of its own", async () => {
    const elder = await approved({ ...(await kg()), email: mail("elder2") });
    const id = await f.submit({ email: mail("younger2"), siblingClaimed: "yes" });
    await f.confirm(id);
    const siblingAdmissionNo = elder.s.admissionNo;
    expect(code(await setSiblingVerdict(OFFICER, id, { verdict: "verified", siblingAdmissionNo }))).toBe("ok");
    expect(code(await approveApplication(OFFICER, id))).toBe("ok");
    expect((await createdFrom(id))[0]!.familyId).not.toBe(elder.family.id);
    expect((await getReview(id))!.siblingEmail).toBe(false); // decided: nothing left to ask
  });

  it("a newer form's phone reaches the family and gives new cards to the approving institution's child only", async () => {
    const phone = { fatherMobile: "+971 50 111 1111", email: mail("phone") };
    const young = await approved({ ...(await kg()), ...phone });
    const old = await approved(phone);
    await allocated(young);
    await allocated(old);
    const [theirs, ours, version] = [await versions(young.e.id), await versions(old.e.id), young.family.version];

    await approved(phone); // the same details: nothing of the family changes, and no document moves
    expect((await familyRow(young.family.id)).version).toBe(version);
    expect([await versions(young.e.id), await versions(old.e.id)]).toEqual([theirs, ours]);

    // a parent the form does not name stays, and a blank clears nothing
    await approved({ email: mail("phone"), fatherMobile: "+971 50 222 2222", motherName: "" });
    expect(await parentsOf(young.family.id)).toEqual([
      ["father", "Fictional Father", "+971502222222"],
      ["mother", "Fictional Mother", null],
    ]);
    expect((await familyRow(young.family.id)).version).toBe(version + 1);
    expect(await versions(young.e.id)).toEqual(theirs);
    expect(await versions(old.e.id)).toEqual(expect.arrayContaining(["id_card 2", "ot_card 2"]));
  });

  it("a re-registered only child keeps their family under the new email; one with a sibling moves to their own", async () => {
    /** A pupil of an earlier year, in this family, with no enrolment yet. */
    const pupil = async (name: string, familyId: string) =>
      existingPupil({ fullName: `${TAG} ${name}`, dob: "2015-03-04", familyId });
    const reRegistered = async (child: typeof student.$inferSelect, over: Record<string, unknown>) => {
      const id = await f.submit({
        admissionType: "re_registration",
        claimedAdmissionNo: child.admissionNo,
        studentName: child.fullName,
        ...over,
      });
      await f.confirm(id, child.admissionNo);
      expect(code(await approveApplication(OFFICER, id))).toBe("ok");
      return familyRow((await db().select().from(student).where(eq(student.id, child.id)))[0]!.familyId);
    };

    const onlyFamily = await newFamily({ loginEmail: mail("before").toLowerCase() });
    expect(await reRegistered(await pupil("Only", onlyFamily), { email: mail("after") })).toMatchObject({
      id: onlyFamily,
      loginEmail: mail("after").toLowerCase(),
    });

    const shared = await newFamily({ loginEmail: mail("shared").toLowerCase() });
    await db().insert(guardian).values({ familyId: shared, relation: "mother", fullName: "Kept Mother" });
    await pupil("Elder", shared);
    const younger = await pupil("Younger", shared);
    const own = await reRegistered(younger, { email: mail("moved"), motherName: "" });
    expect(own.id).not.toBe(shared);
    expect(own.loginEmail).toBe(mail("moved").toLowerCase());
    // the mother the new form does not name is still the child's
    expect((await parentsOf(own.id)).map((p) => p[1])).toEqual(["Fictional Father", "Kept Mother"]);
    expect((await familyRow(shared)).loginEmail).toBe(mail("shared").toLowerCase());

    // joining another family with nobody left behind frees the old address
    const lone = await newFamily({ loginEmail: mail("lone").toLowerCase() });
    expect((await reRegistered(await pupil("Lone", lone), { email: mail("shared") })).id).toBe(shared);
    expect((await familyRow(lone)).loginEmail).toBeNull();

    // another household keeps its own parents: the one the child had is no parent of its children
    const left = await newFamily({ loginEmail: mail("left").toLowerCase() });
    await db().insert(guardian).values({ familyId: left, relation: "mother", fullName: "Their Mother", email: "m@example.com" }); // prettier-ignore
    const reached = await newFamily({ loginEmail: mail("reached").toLowerCase() });
    await pupil("Already there", reached);
    const joined = await reRegistered(await pupil("Coming", left), { email: mail("reached"), motherName: "" });
    expect(joined.id).toBe(reached);
    expect((await parentsOf(reached)).map((p) => p[1])).toEqual(["Fictional Father"]);
    expect((await parentsOf(left)).map((p) => p[1])).toEqual(["Their Mother"]);
  });

  it("a waiting request follows a re-registered child to the other family; an emptied family's contacts close", async () => {
    const office = authUserFor(OFFICER, "admission_officer", RLC);
    const made: string[] = [];
    const pupil = (name: string, familyId: string) =>
      existingPupil({ fullName: `${TAG} ${name}`, dob: "2015-03-04", familyId });
    const family = async (name: string) => {
      const id = await newFamily({ loginEmail: mail(name).toLowerCase() });
      made.push(id);
      return id;
    };
    const ask = async (familyId: string, studentId: string | null) => {
      const about = studentId ? ("health" as const) : ("contacts" as const);
      const [r] = await db().insert(familyRequest).values({ familyId, studentId, about, ask: "Please", askedBy: OFFICER }).returning(); // prettier-ignore
      return r!.id;
    };
    const request = async (id: string) => (await db().select().from(familyRequest).where(eq(familyRequest.id, id)))[0]!;
    const moves = async (child: Awaited<ReturnType<typeof existingPupil>>, to: string) => {
      const id = await f.submit({
        admissionType: "re_registration",
        claimedAdmissionNo: child.admissionNo,
        studentName: child.fullName,
        email: mail(to),
      });
      await f.confirm(id, child.admissionNo);
      expect(code(await approveApplication(OFFICER, id))).toBe("ok");
      return (await db().select().from(student).where(eq(student.id, child.id)))[0]!.familyId;
    };
    /** Listed by the child's name, and answered by the office in the family the child is in now. */
    const answeredThere = async (id: string, familyId: string, child: { id: string; fullName: string }) => {
      expect(await request(id)).toMatchObject({ familyId, outcome: null });
      expect((await waitingChanges(office)).find((r) => r.id === id)?.children).toEqual([child.fullName]);
      const [s] = await db().select().from(student).where(eq(student.id, child.id));
      expect(
        await answerRequest(office, {
          requestId: id,
          about: "health",
          studentVersion: s!.version,
          healthConditions: null,
          healthAllergies: "Peanuts",
          healthMedication: null,
          healthNotes: null,
        }),
      ).toMatchObject({ ok: true });
    };

    // to a family that is there already, leaving nobody behind: the health request goes, the contacts one is closed
    const lone = await family("ask-lone");
    const there = await family("ask-there");
    await pupil("Ask host", there);
    const only = await pupil("Ask only", lone);
    const [health, contacts] = [await ask(lone, only.id), await ask(lone, null)];
    expect(await moves(only, "ask-there")).toBe(there);
    expect(await request(contacts)).toMatchObject({ familyId: lone, outcome: "closed", answeredBy: OFFICER });
    expect((await familyRow(lone)).loginEmail).toBeNull();
    await answeredThere(health, there, only);

    // to a new family, a brother staying: the family's contacts still wait
    const shared = await family("ask-shared");
    await pupil("Ask elder", shared);
    const younger = await pupil("Ask younger", shared);
    const [theirs, kept] = [await ask(shared, younger.id), await ask(shared, null)];
    const own = await moves(younger, "ask-new");
    made.push(own);
    expect(own).not.toBe(shared);
    expect(await request(kept)).toMatchObject({ familyId: shared, outcome: null });
    await answeredThere(theirs, own, younger);

    await db().transaction(async (tx) => {
      await tx.execute(sql`set local session_replication_role = replica`);
      await tx.delete(familyRequest).where(inArray(familyRequest.familyId, made));
    });
  });

  it("two approvals at once with one new email make one family", async () => {
    const forms = [];
    for (let i = 0; i < 2; i++) {
      const id = await f.submit({ email: mail("race") });
      await f.confirm(id);
      forms.push(id);
    }
    const done = await Promise.all(forms.map((id) => approveApplication(OFFICER, id)));
    expect(done.map(code)).toEqual(["ok", "ok"]);
    const kids = await Promise.all(forms.map(async (id) => (await createdFrom(id))[0]!.familyId));
    expect(kids[0]).toBe(kids[1]);
  });

  it("a new home marks the brother who rides, not the new year", async () => {
    const rides = { email: mail("home"), transportOptIn: "yes" };
    const first = await approved(rides);
    const second = await approved({ ...rides, villaDetails: "Villa 2" });
    const marks = async (id: string) => (await db().select().from(enrolment).where(eq(enrolment.id, id)))[0]!;
    expect((await marks(first.e.id)).transportCheck).toBe("address");
    expect((await marks(second.e.id)).transportCheck).toBeNull();
    expect((await familyRow(first.family.id)).villaDetails).toBe("Villa 2");
  });

  it("a re-registered child who changes family with a new home is marked in the year they ride", async () => {
    const elder = await approved({ email: mail("stay"), transportOptIn: "yes" });
    const rider = await approved({ email: mail("stay"), transportOptIn: "yes" });
    // next year's form, read by the function itself: the year's own set-up is the DR-07 test's
    const next = await f.submit({ email: mail("leave"), villaDetails: "Villa 9" });
    const joined = await withActor(OFFICER, "test", async (tx) => joinFamily(tx, await row(next), rider.s));
    expect(joined.familyId).not.toBe(rider.family.id);
    const mark = async (id: string) => (await db().select().from(enrolment).where(eq(enrolment.id, id)))[0]!;
    expect((await mark(rider.e.id)).transportCheck).toBe("address");
    expect((await mark(elder.e.id)).transportCheck).toBeNull();
  });
});
