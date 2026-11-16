import "./setup";
import { and, eq, sql } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db/client";
import { application, enrolment, feePlan, feePlanLine, guardian, student, tuitionRate } from "@/lib/db/schema";
import { approveApplication, approveMany } from "@/lib/workflows/approve";
import { saveOfficerDiscount } from "@/lib/workflows/fees";
import { confirmApplication, lockAdmissionNo, setSiblingVerdict } from "@/lib/workflows/review";
import { code, fixtures, gradeId, OFFICER, OMAR, RLC, row, view, YEAR } from "./forms";

const TAG = `m5appr-${Date.now()}`;
const f = fixtures(TAG);
afterAll(f.cleanup);

const enrolmentsOf = (id: string) => db().select().from(enrolment).where(eq(enrolment.applicationId, id));
const createdFrom = (id: string) => db().select().from(student).where(eq(student.createdFromApplicationId, id));
/** A pupil already at Raiz, made directly for one test (students otherwise come only from approval). */
async function existingPupil(over: Partial<typeof student.$inferInsert> = {}) {
  const [s] = await db()
    .insert(student)
    .values({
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

describe("approveApplication (data-model §6)", () => {
  it("creates the student, both guardians, the enrolment and a frozen plan; the form is Approved", async () => {
    const id = await f.submit({ transportOptIn: "yes", siblingClaimed: "yes", mobile: "+971 50 111 2222" });
    const no = await f.confirm(id);
    expect(code(await setSiblingVerdict(OFFICER, id, { verdict: "verified", siblingAdmissionNo: OMAR }))).toBe("ok");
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
      villaDetails: "Villa 1",
      areaId: a.areaId,
      status: "active",
    });
    const gs = await db().select().from(guardian).where(eq(guardian.studentId, s.id));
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
      transportOptIn: true,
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

  it("re-checks the sibling: withdrawn, or no longer older, since the verdict is refused", async () => {
    const sib = await existingPupil({ dob: "2012-06-01", status: "active" });
    const id = await f.submit({ siblingClaimed: "yes" });
    await f.confirm(id);
    expect(
      code(await setSiblingVerdict(OFFICER, id, { verdict: "verified", siblingAdmissionNo: sib.admissionNo })),
    ).toBe("ok");
    await db().update(student).set({ status: "withdrawn" }).where(eq(student.id, sib.id));
    expect(code(await approveApplication(OFFICER, id))).toBe("sibling_changed");
    await db().update(student).set({ status: "active" }).where(eq(student.id, sib.id));
    await db().update(application).set({ dob: "2011-01-01" }).where(eq(application.id, id)); // child now older
    expect(code(await approveApplication(OFFICER, id))).toBe("sibling_changed");
    await db().update(application).set({ dob: "2015-03-04" }).where(eq(application.id, id));
    expect(code(await approveApplication(OFFICER, id))).toBe("ok");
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
    expect(await db().select().from(guardian).where(eq(guardian.studentId, pupil.id))).toHaveLength(2);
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

  it("a pupil who left as alumni cannot be re-registered", async () => {
    const pupil = await existingPupil({ fullName: `${TAG} Alumnus`, dob: "2015-03-04", status: "alumni" });
    const id = await f.submit({
      admissionType: "re_registration",
      claimedAdmissionNo: pupil.admissionNo,
      studentName: `${TAG} Alumnus`,
    });
    await f.confirm(id, pupil.admissionNo);
    expect(code(await approveApplication(OFFICER, id))).toBe("student_left");
    expect(await enrolmentsOf(id)).toEqual([]);
  });

  it("a grade without fees this year cannot be approved, and nothing is written", async () => {
    const g1 = await gradeId("GRADE-1");
    const [rate] = await db()
      .select()
      .from(tuitionRate)
      .where(and(eq(tuitionRate.institutionId, RLC), eq(tuitionRate.gradeId, g1)));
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

describe("the admission number lock (ADR-015, M4 hand-over)", () => {
  it("approve waits for the number's lock before it creates a student", async () => {
    const id = await f.submit();
    const no = await f.confirm(id);
    let settled = false;
    let approval!: Promise<unknown>;
    await db().transaction(async (tx) => {
      await lockAdmissionNo(tx, no); // as a confirmation of the same number would
      approval = approveApplication(OFFICER, id).finally(() => (settled = true));
      await new Promise((r) => setTimeout(r, 750));
      expect(settled).toBe(false);
    });
    expect(code((await approval) as { ok: boolean })).toBe("ok");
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
            or row_id = ${e.feePlanId} or new->>'fee_plan_id' = ${e.feePlanId} or new->>'student_id' = ${e.studentId})`,
    );
    expect(logged.map((l) => l.table_name).sort()).toEqual([
      "application",
      "enrolment",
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
