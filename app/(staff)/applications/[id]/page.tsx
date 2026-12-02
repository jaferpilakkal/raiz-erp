import { Card } from "@/components/Card";
import { ConfirmFields } from "@/components/ConfirmFields";
import { CorrectSection } from "@/components/CorrectSection";
import { Field, fileClass } from "@/components/Field";
import { LockSection } from "@/components/LockSection";
import { OfficerConfirmForm } from "@/components/OfficerConfirmForm";
import { RecordSections, recordGrid, tag, Val, type Section } from "@/components/RecordSections";
import { SiblingCheck } from "@/components/SiblingCheck";
import { chip } from "@/components/StatusBadge";
import {
  confirmAction,
  correctAction,
  saveConfirmAction,
  savePhotoAction,
  saveSectionAction,
} from "@/lib/actions/review";
import { unlockAction } from "@/lib/actions/unlock";
import { sameChild } from "@/lib/applications/admission-no";
import { computeChecks } from "@/lib/applications/checks";
import { today } from "@/lib/db/applications";
import { db } from "@/lib/db/client";
import { activeAreas, gradeChoices, numberConflict, numberOwner, suggestAdmissionNo } from "@/lib/db/review";
import { signedUrl } from "@/lib/documents/read";
import { formatAdmissionType, formatDate, formatGrade } from "@/lib/format";
import { OPEN_STATUSES } from "@/lib/workflows/transitions";
import { feesEnrolmentId } from "@/lib/db/collection";
import { ReviewHeader } from "./header";
import { loadReview } from "./load";

export default async function ReviewPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { user, review: r } = await loadReview(id);
  const enrolmentId = r.status === "approved" ? await feesEnrolmentId(user, r.id) : null;
  const open = OPEN_STATUSES.includes(r.status);
  const confirmed = r.admissionNo !== null;
  const [activeGrades, activeAreaList, suggestion, photo] = await Promise.all([
    gradeChoices(r.institutionId),
    activeAreas(),
    suggestAdmissionNo(r.academicYearId, r.institutionId),
    signedUrl("photos", r.photoPath),
  ]);
  const conflict =
    open && r.admissionNo
      ? await numberConflict(db(), {
          no: r.admissionNo,
          admissionType: r.admissionType,
          yearId: r.academicYearId,
          formId: r.id,
        })
      : null;
  // a grade or area switched off since the form came in stays selectable, so a save never changes it silently
  const grades = activeGrades.some((g) => g.id === r.gradeId)
    ? activeGrades
    : [{ id: r.gradeId, programName: r.programName, gradeName: r.gradeName }, ...activeGrades];
  const checks = computeChecks(r);
  const save = (section: Section) => saveSectionAction.bind(null, r.id, section);
  const unlock = (section: Section) => unlockAction.bind(null, "application", section, r.id);
  const confirmFields = {
    version: r.version,
    grades,
    gradeId: r.gradeId,
    admissionType: r.admissionType,
    admissionNo:
      r.admissionNo ??
      (r.admissionType === "re_registration" ? (r.claimedAdmissionNo ?? "").trim().toUpperCase() : (suggestion ?? "")),
    admissionDate: r.admissionDate ?? today(),
    suggestion,
  };
  // a re-registration keeps the child's own number: say whose it is, and warn when it looks like someone else's (ADR-015)
  const shownNo = confirmFields.admissionNo;
  const owner = open && r.admissionType === "re_registration" && shownNo ? await numberOwner(shownNo) : null;
  const ownerNote = owner && (
    <span className="text-xs" data-testid="number-owner">
      On student: {owner.fullName}{" "}
      {!sameChild(owner, { fullName: r.studentName, dob: r.dob }) && (
        <span className="rounded-md bg-status-parent-soft px-2 py-0.5 font-medium text-status-parent">
          Not this child?
        </span>
      )}
    </span>
  );

  const confirmView = (
    <dl className={`${recordGrid} sm:grid-cols-2`} data-testid="officer-confirms">
      <Val label="Program · grade">
        {r.programName} · {formatGrade(r.gradeName)}
      </Val>
      <Val label="Admission type">{formatAdmissionType(r.admissionType)}</Val>
      <Val label="Admission number">
        {r.admissionNo && (
          <>
            {r.admissionNo}{" "}
            {open && (
              <span className={tag(!conflict)} title={conflict?.message}>
                {conflict ? "Taken" : "Unique"}
              </span>
            )}
            {ownerNote && <br />}
            {ownerNote}
          </>
        )}
      </Val>
      <Val label="Admission date">{r.admissionDate && formatDate(r.admissionDate)}</Val>
    </dl>
  );
  // an approved form is corrected while its enrolment is still Approved or Enrolled; a rejected one stays closed
  const correctable = r.status === "approved" && (r.listStatus === "approved" || r.listStatus === "enrolled");

  return (
    <div className="grid gap-4">
      <ReviewHeader review={r} showContinue={!confirmed} feesHref={enrolmentId && `/fee-collection/${enrolmentId}`} />
      <div className="grid gap-5 lg:grid-cols-3">
        <div className="grid content-start gap-5 lg:col-span-2">
          {/* the form's photo (Q16), as on screen 12; a decided form's photo is the student's */}
          <LockSection
            title="Photo"
            closed={!open}
            onSave={savePhotoAction.bind(null, r.id)}
            onUnlock={unlockAction.bind(null, "application", "photo", r.id)}
            view={
              photo ? (
                // eslint-disable-next-line @next/next/no-img-element -- a 5-minute signed URL; next/image would cache it
                <img src={photo} alt={`Photo of ${r.studentName}`} className="h-32 w-auto rounded-lg border" />
              ) : (
                <p className="text-sm">
                  <span className={chip("parent")}>Photo missing</span>
                </p>
              )
            }
            fields={
              <Field label="Photo (JPEG, PNG or WebP, up to 2 MB)">
                <input
                  type="file"
                  name="photo"
                  accept="image/jpeg,image/png,image/webp"
                  required
                  className={fileClass}
                />
                <input type="hidden" name="version" value={r.version} />
              </Field>
            }
          />
          <RecordSections r={r} areas={activeAreaList} save={save} unlock={unlock} closed={!open} transport="asked" />
        </div>

        <div className="grid content-start gap-5">
          {open && confirmed ? (
            <LockSection
              title="Officer confirms"
              onUnlock={unlockAction.bind(null, "application", "confirm", r.id)}
              onSave={saveConfirmAction.bind(null, r.id)}
              view={confirmView}
              fields={<ConfirmFields {...confirmFields} numberNote={ownerNote} />}
            />
          ) : !open ? (
            // after approval: grade, type and date, while the enrolment is Approved or Enrolled (ADR-023)
            <CorrectSection
              title="Officer confirms"
              closed={!correctable}
              onUnlock={unlockAction.bind(null, "application", "correct", r.id)}
              onSave={correctAction.bind(null, r.id)}
              view={confirmView}
              fields={<ConfirmFields {...confirmFields} numberFixed />}
            />
          ) : (
            <Card title="Officer confirms">
              <OfficerConfirmForm action={confirmAction.bind(null, r.id)} {...confirmFields} numberNote={ownerNote} />
            </Card>
          )}

          <Card title="Sibling verification">
            <SiblingCheck
              formId={r.id}
              claimText={r.siblingClaimed ? r.siblingClaimText : null}
              verdict={r.siblingVerdict}
              sibling={r.sibling}
              closed={!open}
            />
          </Card>

          <Card title="Checks">
            <table className="w-full text-sm [&_tr:hover]:bg-transparent" data-testid="checks">
              <tbody>
                {checks.map((c) => (
                  <tr key={c.key} className="border-t first:border-t-0">
                    <td className="px-0 py-2">{c.label}</td>
                    <td className="px-0 py-2 text-right">
                      <span
                        className={
                          c.ok
                            ? tag(true)
                            : "rounded-md bg-status-parent-soft px-2 py-0.5 text-xs font-medium whitespace-nowrap text-status-parent"
                        }
                      >
                        {c.value}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="mt-3 text-xs text-muted-foreground">
              These warn rather than block, except a duplicate admission number.
            </p>
          </Card>
        </div>
      </div>
    </div>
  );
}
