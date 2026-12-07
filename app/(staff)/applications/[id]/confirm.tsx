import { Badge } from "@/components/ui/badge";
import { Section } from "@/components/ui/section";
import { OfficerConfirmForm } from "@/components/OfficerConfirmForm";
import { confirmAction } from "@/lib/actions/review";
import { sameChild } from "@/lib/applications/admission-no";
import { today } from "@/lib/db/applications";
import { gradeChoices, numberOwner, suggestAdmissionNo } from "@/lib/db/review";
import type { Review } from "@/lib/db/review";

/**
 * "Officer confirms" on the Fees tab (13e.3): the same form and action as Details used to carry, shown while a form
 * is open and its number and date are not yet confirmed. Confirming reloads this tab with the grade's fees.
 */
export async function ConfirmOnFees({ review: r }: { review: Review }) {
  const [activeGrades, suggestion] = await Promise.all([
    gradeChoices(r.institutionId),
    suggestAdmissionNo(r.academicYearId, r.institutionId),
  ]);
  // a grade switched off since the form came in stays selectable, so a save never changes it silently
  const grades = activeGrades.some((g) => g.id === r.gradeId)
    ? activeGrades
    : [{ id: r.gradeId, programName: r.programName, gradeName: r.gradeName }, ...activeGrades];
  const admissionNo =
    r.admissionNo ??
    (r.admissionType === "re_registration" ? (r.claimedAdmissionNo ?? "").trim().toUpperCase() : (suggestion ?? ""));
  const owner = r.admissionType === "re_registration" && admissionNo ? await numberOwner(admissionNo) : null;
  const ownerNote = owner && (
    <span className="text-xs" data-testid="number-owner">
      On student: {owner.fullName}{" "}
      {!sameChild(owner, { fullName: r.studentName, dob: r.dob }) && <Badge role="warning">Not this child?</Badge>}
    </span>
  );
  return (
    <Section title="Officer confirms" surface="boxed">
      <OfficerConfirmForm
        action={confirmAction.bind(null, r.id)}
        version={r.version}
        grades={grades}
        gradeId={r.gradeId}
        admissionType={r.admissionType}
        admissionNo={admissionNo}
        admissionDate={r.admissionDate ?? today()}
        suggestion={suggestion}
        numberNote={ownerNote}
      />
    </Section>
  );
}
