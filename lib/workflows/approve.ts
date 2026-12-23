import * as Sentry from "@sentry/nextjs";
import { and, asc, eq, inArray, sql } from "drizzle-orm";
import { sameChild } from "@/lib/applications/admission-no";
import { feeFingerprint } from "@/lib/applications/fee-plan";
import { computeFlags, FLAG_LABEL } from "@/lib/applications/flags";
import { STATUS_LABEL } from "@/lib/applications/labels";
import { enrolmentFromForm, keepWhereBlank, studentFromForm } from "@/lib/applications/to-student";
import { duplicate, today } from "@/lib/db/applications";
import { db } from "@/lib/db/client";
import { loadPlan } from "@/lib/db/fee-plan";
import { numberConflict, type NumberConflict } from "@/lib/db/review";
import { academicYear, application, enrolment, student } from "@/lib/db/schema";
import { withActor } from "@/lib/db/with-actor";
import { inScope, refreshDocuments, refreshDocumentsIn } from "@/lib/documents/refresh";
import { computeFeePlan } from "@/lib/fees";
import { joinFamily } from "./family/family";
import { childMoved } from "./family/requests";
import { freezePlan, syncSiblingDiscount } from "./fees";
import { checkNextYear } from "./transport/next-year";
import { lockForm } from "./form";
import { lockAdmissionNo } from "./review";
import { APPLICATION_MOVES, canMove, fromsOf, OPEN_STATUSES, STUDENT_MOVES } from "./transitions";

type ApproveError = {
  code:
    | "not_found"
    | "closed"
    | "not_confirmed"
    | "flags"
    | NumberConflict["code"]
    | "sibling_changed"
    | "confirm_link"
    | "student_left"
    | "no_fee_structure"
    | "stale";
  message: string;
};
export type ApproveResult = { ok: true; studentId: string } | { ok: false; error: ApproveError };
const fail = (code: ApproveError["code"], message: string) => ({ ok: false, error: { code, message } }) as const;

/**
 * Approve (data-model §6, ADR-007): the only way a student, their family, an enrolment and a frozen fee plan come
 * into being, all in one transaction or not at all. Every check runs before the first write, so a refusal writes
 * nothing. `seen` is the plan the officer looked at (screen 6): approval refuses fees that changed since. `bulk`
 * (screen 4) also refuses forms with open flags or a number that looks like another child's.
 */
export async function approveApplication(
  actorId: string,
  id: string,
  opts: { confirmLink?: boolean; bulk?: boolean; seen?: { version: number; fees: string } } = {},
): Promise<ApproveResult> {
  return withActor(actorId, "approve", async (tx) => {
    const a = await lockForm(tx, id);
    if (!a) return fail("not_found", "This form is not available to you.");
    if (!OPEN_STATUSES.includes(a.status))
      return fail(
        "closed",
        a.status === "approved" ? "This form is already approved." : `This form is ${STATUS_LABEL[a.status]}.`,
      );
    const no = a.admissionNo;
    if (!no || !a.admissionDate)
      return fail("not_confirmed", "Confirm the admission number and date on the Details tab first.");
    if (opts.bulk) {
      const [{ dup }] = await tx.select({ dup: duplicate }).from(application).where(eq(application.id, id));
      const flags = computeFlags({ ...a, duplicate: dup }, today());
      if (flags.length)
        return fail("flags", `${flags.map((f) => FLAG_LABEL[f]).join(", ")}. Open the form to approve it.`);
    }

    // a save of the year's days or months waits for this approval, and this one for it: the plan keeps the year's months
    await tx
      .select({ id: academicYear.id })
      .from(academicYear)
      .where(eq(academicYear.id, a.academicYearId))
      .for("key share");

    // the admission number rule again, under the same lock confirm takes (ADR-015)
    await lockAdmissionNo(tx, no);
    const conflict = await numberConflict(tx, {
      no,
      admissionType: a.admissionType,
      yearId: a.academicYearId,
      formId: id,
    });
    if (conflict) return fail(conflict.code, conflict.message);

    // a sibling chosen from the search must still be active; one verified by hand has none (owner, 23 Nov 2026)
    if (a.siblingVerdict === "verified" && a.siblingStudentId) {
      const [sib] = await tx.select({ status: student.status }).from(student).where(eq(student.id, a.siblingStudentId));
      if (sib?.status !== "active")
        return fail(
          "sibling_changed",
          "The verified sibling is no longer an active student. Record the sibling verdict again.",
        );
    }

    // a re-registration links the student who holds the number; one that looks like another child is never silent.
    // The message names the student only: their date of birth is more than the sibling search may show (data-model §8).
    const [owner] = await tx.select().from(student).where(eq(student.admissionNo, no)).for("update");
    if (owner && !sameChild(owner, { fullName: a.studentName, dob: a.dob }) && (opts.bulk || !opts.confirmLink))
      return fail(
        "confirm_link",
        `${no} belongs to ${owner.fullName}, whose name or date of birth differs from this form. ` +
          (opts.bulk ? "Open the form to approve it." : 'Tick "Same child" to link this form to that student.'),
      );
    if (owner && owner.status !== "active" && !canMove(STUDENT_MOVES, owner.status, "active"))
      return fail("student_left", `${owner.fullName} has left Raiz, so ${no} cannot be re-registered.`);
    const p = await loadPlan(tx, a);
    if (!p.input)
      return fail("no_fee_structure", "There are no fees for this grade and year yet. Set them up in Masters → Fees.");
    // a save by someone else, or a fee structure change, since the page was shown: the letter would print other figures
    const { seen } = opts;
    if (seen && ((p.plan?.version ?? 0) !== seen.version || feeFingerprint(computeFeePlan(p.input)) !== seen.fees))
      return fail("stale", "The fees changed since this page was opened. Reload it and check them before approving.");

    // every check passed: from here on everything is written, or nothing.
    // A blank on a re-registration form keeps what the student already has (no photo this year keeps last year's).
    const person = owner ? keepWhereBlank(studentFromForm(a), owner) : studentFromForm(a);
    const { familyId, changed } = await joinFamily(tx, a, owner);
    const [{ id: studentId }] = owner
      ? await tx
          .update(student)
          .set({ ...person, familyId, status: "active", version: sql`${student.version} + 1` })
          .where(eq(student.id, owner.id))
          .returning({ id: student.id })
      : await tx
          .insert(student)
          .values({ ...person, familyId, admissionNo: no, createdFromApplicationId: a.id })
          .returning({ id: student.id });
    if (owner && owner.familyId !== familyId) await childMoved(tx, actorId, studentId, owner.familyId, familyId);
    await syncSiblingDiscount(tx, actorId, a, a.siblingVerdict === "verified");
    const feePlanId = await freezePlan(tx, a, p.input);
    const [{ id: enrolmentId }] = await tx
      .insert(enrolment)
      .values({
        ...enrolmentFromForm(a),
        studentId,
        feePlanId,
        status: "approved",
        approvedBy: actorId,
        approvedAt: new Date(),
      })
      .returning({ id: enrolment.id });
    await refreshDocuments(tx, enrolmentId, "approval"); // letter v1 (requirements §4.7): from approval, never a button
    // a re-registration may have changed the shared person, and a form the family: earlier years' and the brothers' and
    // sisters' documents print them too
    if (owner || changed) await refreshDocumentsIn(tx, inScope.family(familyId, a.institutionId));
    if (owner) await checkNextYear(tx, enrolmentId, a.submittedAt);
    const moved = await tx
      .update(application)
      .set({ status: "approved", reviewedBy: actorId, decidedAt: new Date(), version: sql`${application.version} + 1` })
      .where(and(eq(application.id, id), inArray(application.status, fromsOf(APPLICATION_MOVES, "approved"))))
      .returning({ id: application.id });
    if (!moved.length) throw new Error("approveApplication: the locked form changed status");
    return { ok: true, studentId };
  });
}

/**
 * Bulk approve (screen 4, requirements §6 Q2): one transaction per form, so a refusal or an error stops only its own
 * row. Each transaction holds one form lock, then one number lock, so concurrent approvals cannot deadlock; admission
 * number order keeps the run predictable. Callers authorize every id.
 */
export async function approveMany(actorId: string, ids: string[]) {
  const rows = ids.length
    ? await db()
        .select({ id: application.id, name: application.studentName })
        .from(application)
        .where(inArray(application.id, ids))
        .orderBy(asc(application.admissionNo))
    : [];
  const done: string[] = [];
  const refused: { name: string; message: string }[] = [];
  for (const r of rows) {
    try {
      const res = await approveApplication(actorId, r.id, { bulk: true });
      if (res.ok) done.push(r.id);
      else refused.push({ name: r.name, message: res.error.message });
    } catch (e) {
      Sentry.captureException(e); // beforeSend drops the failed query's params (lib/sentry.ts)
      refused.push({ name: r.name, message: "Could not be approved just now. Try again." });
    }
  }
  return { approved: done.length, refused, ids: done };
}
