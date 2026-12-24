import * as Sentry from "@sentry/nextjs";
import { and, asc, eq, inArray, isNotNull, ne, sql } from "drizzle-orm";
import { sameChild } from "@/lib/applications/admission-no";
import { feeFingerprint } from "@/lib/applications/fee-plan";
import { computeFlags, FLAG_LABEL } from "@/lib/applications/flags";
import { STATUS_LABEL } from "@/lib/applications/labels";
import { enrolmentFromForm, keepWhereBlank, recordFromAnswer, studentFromForm } from "@/lib/applications/to-student";
import { answerChecks, duplicate, today } from "@/lib/db/applications";
import { db } from "@/lib/db/client";
import { loadPlan } from "@/lib/db/fee-plan";
import { numberConflict, placedIn, type NumberConflict } from "@/lib/db/review";
import { academicYear, application, enrolment, family, reRegistration, student } from "@/lib/db/schema";
import { withActor } from "@/lib/db/with-actor";
import { inScope, refreshDocuments, refreshDocumentsIn } from "@/lib/documents/refresh";
import { computeFeePlan } from "@/lib/fees";
import { joinFamily, lockFamily, lockFamilyEmail, saveContacts } from "./family/family";
import { childMoved } from "./family/requests";
import { freezePlan, syncSiblingDiscount } from "./fees";
import { checkNextYear, keepPlace } from "./transport/next-year";
import { pinForNextYear } from "./transport/pin";
import { lockAdmissionNo, lockForm } from "./form";
import { letterWaits } from "./reregistration";
import { lockPlacesOf, siblingsFollow } from "./siblings";
import { settleStudent } from "./students";
import { APPLICATION_MOVES, fromsOf, OPEN_STATUSES } from "./transitions";

type ApproveError = {
  code:
    | "not_found"
    | "closed"
    | "not_confirmed"
    | "flags"
    | NumberConflict["code"]
    | "sibling_changed"
    | "sibling_first"
    | "email_taken"
    | "confirm_link"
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
 * (screen 4) also refuses forms with open flags or a number that looks like another child's, and lets the letters of
 * the answers take their turn in the queue. An answer (Y6) is approved the same way, of the child it was sent for, and
 * writes on the record only what the parent changed; this year's place and the family's home stay as they are.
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
      const [seen] = await tx
        .select({ duplicate, ...answerChecks })
        .from(application)
        .where(eq(application.id, id));
      const flags = computeFlags({ ...a, ...seen! }, today());
      if (flags.length)
        return fail("flags", `${flags.map((f) => FLAG_LABEL[f]).join(", ")}. Open the form to approve it.`);
      // the brother's or sister's place gives the 10% (`siblingsFollow`), so the letter prints it
      if (a.siblingClaimed && a.siblingVerdict === null)
        return fail("sibling_first", "Approve the brother's or sister's form first, for the sibling discount.");
    }

    // a save of the year's days or months waits for this approval, and this one for it: the plan keeps the year's months
    await tx
      .select({ id: academicYear.id })
      .from(academicYear)
      .where(eq(academicYear.id, a.academicYearId))
      .for("key share");

    await lockPlacesOf(tx, a.academicYearId);
    // the admission number rule again, under the same lock confirm takes (ADR-015)
    await lockAdmissionNo(tx, no);
    const conflict = await numberConflict(tx, {
      no,
      admissionType: a.admissionType,
      yearId: a.academicYearId,
      formId: id,
    });
    if (conflict) return fail(conflict.code, conflict.message);

    // a sibling chosen from the search needs a place in the form's school year; one verified by hand has none (owner,
    // 23 Nov 2026)
    if (a.siblingVerdict === "verified" && a.siblingStudentId) {
      const [sib] = await tx
        .select({ placed: placedIn(a.academicYearId) })
        .from(student)
        .where(eq(student.id, a.siblingStudentId));
      if (!sib?.placed)
        return fail(
          "sibling_changed",
          "The verified sibling has no place at Raiz in this form's school year. Record the sibling verdict again.",
        );
    }

    // a re-registration links the student who holds the number; one that looks like another child is never silent.
    // The message names the student only: their date of birth is more than the sibling search may show (data-model §8).
    const [owner] = await tx.select().from(student).where(eq(student.admissionNo, no)).for("update");
    if (a.studentId && owner?.id !== a.studentId)
      return fail("confirm_link", `${no} is not the admission number of the child this form was sent for.`);
    if (
      owner &&
      !a.studentId &&
      !sameChild(owner, { fullName: a.studentName, dob: a.dob }) &&
      (opts.bulk || !opts.confirmLink)
    )
      return fail(
        "confirm_link",
        `${no} belongs to ${owner.fullName}, whose name or date of birth differs from this form. ` +
          (opts.bulk ? "Open the form to approve it." : 'Tick "Same child" to link this form to that student.'),
      );
    // the sections an answer changed, which are all it writes on the record
    const [sent] = a.studentId
      ? await tx
          .select({ changed: reRegistration.changed })
          .from(reRegistration)
          .where(eq(reRegistration.applicationId, id))
      : [];
    const answer = a.studentId ? recordFromAnswer(a, sent?.changed ?? []) : null;
    const loginEmail = answer?.contacts?.loginEmail;
    if (loginEmail) {
      await lockFamilyEmail(tx, loginEmail);
      const [taken] = await tx
        .select({ id: family.id })
        .from(family)
        .where(and(eq(family.loginEmail, loginEmail), ne(family.id, owner!.familyId)));
      if (taken)
        return fail("email_taken", "The new email is another family's login now. Correct it on the Details tab first.");
    }
    const p = await loadPlan(tx, a);
    if (!p.input)
      return fail("no_fee_structure", "There are no fees for this grade and year yet. Set them up in Masters → Fees.");
    // a save by someone else, or a fee structure change, since the page was shown: the letter would print other figures
    const { seen } = opts;
    if (seen && ((p.plan?.version ?? 0) !== seen.version || feeFingerprint(computeFeePlan(p.input)) !== seen.fees))
      return fail("stale", "The fees changed since this page was opened. Reload it and check them before approving.");

    // every check passed: from here on everything is written, or nothing.
    // A blank on a re-registration form keeps what the student already has (no photo this year keeps last year's).
    const person = answer?.student ?? (owner ? keepWhereBlank(studentFromForm(a), owner) : studentFromForm(a));
    // an answer keeps the child in the family they are in, whatever its email, and its home waits for the new year
    const { familyId, changed } = answer
      ? {
          familyId: (await lockFamily(tx, owner!.familyId)).id,
          changed: !!answer.contacts && (await saveContacts(tx, owner!.familyId, answer.contacts)),
        }
      : await joinFamily(tx, a, owner);
    const [{ id: studentId }] = owner
      ? await tx
          .update(student)
          .set({ ...person, familyId, version: sql`${student.version} + 1` })
          .where(eq(student.id, owner.id))
          .returning({ id: student.id })
      : await tx
          .insert(student)
          .values({ ...studentFromForm(a), familyId, admissionNo: no, createdFromApplicationId: a.id })
          .returning({ id: student.id });
    if (owner && owner.familyId !== familyId) await childMoved(tx, actorId, studentId, owner.familyId, familyId);
    await syncSiblingDiscount(tx, actorId, a, a.siblingVerdict === "verified");
    const feePlanId = await freezePlan(tx, a, p.input);
    const [{ id: enrolmentId }] = await tx
      .insert(enrolment)
      .values({
        ...enrolmentFromForm(a),
        ...(answer && (await pinForNextYear(tx, id))),
        studentId,
        feePlanId,
        status: "approved",
        approvedBy: actorId,
        approvedAt: new Date(),
      })
      .returning({ id: enrolment.id });
    await settleStudent(tx, studentId, today()); // a child who had left is Active again, under the same number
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
    await siblingsFollow(tx, actorId, studentId, a.academicYearId, true);
    if (owner) await keepPlace(tx, { id: actorId }, enrolmentId); // the buses are locked last
    if (answer) await letterWaits(tx, id, !!opts.bulk);
    return { ok: true, studentId };
  });
}

/**
 * Bulk approve (screen 4, requirements §6 Q2): one transaction per form, so a refusal or an error stops only its own
 * row. Each transaction holds one form lock, the year's and one number's, so concurrent approvals cannot deadlock; admission
 * number order keeps the run predictable, the forms whose sibling claim is open last: the others' places give the 10%.
 * `letters`: the forms whose letter is still to be mailed; an answer's takes its turn in the queue. Callers authorize
 * every id.
 */
export async function approveMany(actorId: string, ids: string[]) {
  const rows = ids.length
    ? await db()
        .select({ id: application.id, name: application.studentName, answers: isNotNull(application.studentId) })
        .from(application)
        .where(inArray(application.id, ids))
        .orderBy(
          sql`${application.siblingClaimed} and ${application.siblingVerdict} is null`,
          asc(application.admissionNo),
        )
    : [];
  const done: typeof rows = [];
  const refused: { name: string; message: string }[] = [];
  for (const r of rows) {
    try {
      const res = await approveApplication(actorId, r.id, { bulk: true });
      if (res.ok) done.push(r);
      else refused.push({ name: r.name, message: res.error.message });
    } catch (e) {
      Sentry.captureException(e); // beforeSend drops the failed query's params (lib/sentry.ts)
      refused.push({ name: r.name, message: "Could not be approved just now. Try again." });
    }
  }
  return { approved: done.length, refused, letters: done.filter((r) => !r.answers).map((r) => r.id) };
}
