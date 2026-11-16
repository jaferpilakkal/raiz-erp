import { and, eq, inArray, sql } from "drizzle-orm";
import { sameChild } from "@/lib/applications/admission-no";
import { computeFlags, FLAG_LABEL } from "@/lib/applications/flags";
import { STATUS_LABEL } from "@/lib/applications/labels";
import { enrolmentFromForm, guardiansFromForm, studentFromForm } from "@/lib/applications/to-student";
import { duplicate, today } from "@/lib/db/applications";
import { db } from "@/lib/db/client";
import { loadPlan } from "@/lib/db/fee-plan";
import { numberConflict, type NumberConflict } from "@/lib/db/review";
import { application, enrolment, guardian, student } from "@/lib/db/schema";
import { withActor } from "@/lib/db/with-actor";
import { freezePlan, syncSiblingDiscount } from "./fees";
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
    | "no_fee_structure";
  message: string;
};
export type ApproveResult = { ok: true; studentId: string } | { ok: false; error: ApproveError };
const fail = (code: ApproveError["code"], message: string) => ({ ok: false, error: { code, message } }) as const;

/**
 * Approve (data-model §6, ADR-007): the only way a student, their guardians, an enrolment and a frozen fee plan come
 * into being, all in one transaction or not at all. Every check runs before the first write, so a refusal writes
 * nothing. `bulk` (screen 4) also refuses forms with open flags or a number that looks like another child's.
 */
export async function approveApplication(
  actorId: string,
  id: string,
  opts: { confirmLink?: boolean; bulk?: boolean } = {},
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

    // the admission number rule again, under the same lock confirm takes (ADR-015)
    await lockAdmissionNo(tx, no);
    const conflict = await numberConflict(tx, {
      no,
      admissionType: a.admissionType,
      yearId: a.academicYearId,
      formId: id,
    });
    if (conflict) return fail(conflict.code, conflict.message);

    // the sibling must still be active and older (data-model §6; Q21 keeps M4's refusal)
    if (a.siblingVerdict === "verified") {
      const [sib] = a.siblingStudentId
        ? await tx
            .select({ status: student.status, dob: student.dob })
            .from(student)
            .where(eq(student.id, a.siblingStudentId))
        : [];
      if (!sib || sib.status !== "active" || !(sib.dob < a.dob))
        return fail(
          "sibling_changed",
          "The verified sibling is no longer an active, older student. Record the sibling verdict again.",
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
    if (!(await loadPlan(tx, a)).input)
      return fail("no_fee_structure", "There are no fees for this grade and year yet. Set them up in Masters → Fees.");

    // every check passed: from here on everything is written, or nothing
    const person = studentFromForm(a);
    const [{ id: studentId }] = owner
      ? await tx
          .update(student)
          .set({ ...person, status: "active", version: sql`${student.version} + 1` })
          .where(eq(student.id, owner.id))
          .returning({ id: student.id })
      : await tx
          .insert(student)
          .values({ ...person, admissionNo: no, createdFromApplicationId: a.id })
          .returning({ id: student.id });
    for (const { relation, ...g } of guardiansFromForm(a))
      await tx
        .insert(guardian)
        .values({ ...g, relation, studentId })
        .onConflictDoUpdate({ target: [guardian.studentId, guardian.relation], set: g });
    await syncSiblingDiscount(tx, actorId, a, a.siblingVerdict === "verified");
    const feePlanId = await freezePlan(tx, a);
    await tx.insert(enrolment).values({
      ...enrolmentFromForm(a),
      studentId,
      feePlanId,
      status: "approved",
      approvedBy: actorId,
      approvedAt: new Date(),
    });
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
 * Bulk approve (screen 4, requirements §6 Q2): one transaction per form, in admission number order, so a refusal
 * stops only its own row and two bulk approvals take their locks in the same order. Callers authorize every id.
 */
export async function approveMany(actorId: string, ids: string[]) {
  const rows = ids.length
    ? await db()
        .select({ id: application.id, no: application.admissionNo, name: application.studentName })
        .from(application)
        .where(inArray(application.id, ids))
    : [];
  rows.sort((x, y) => ((x.no ?? "") < (y.no ?? "") ? -1 : (x.no ?? "") > (y.no ?? "") ? 1 : 0));
  let approved = 0;
  const refused: { name: string; message: string }[] = [];
  for (const r of rows) {
    const res = await approveApplication(actorId, r.id, { bulk: true });
    if (res.ok) approved++;
    else refused.push({ name: r.name, message: res.error.message });
  }
  return { approved, refused };
}
