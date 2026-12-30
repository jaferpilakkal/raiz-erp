import { Page } from "@/components/ui/page";
import { Section } from "@/components/ui/section";
import { FileInput } from "@/components/ui/file-input";
import { Field } from "@/components/ui/field";
import { ConfirmFields } from "@/components/ConfirmFields";
import { CorrectSection } from "@/components/CorrectSection";
import { LockSection } from "@/components/LockSection";
import { EmptyState } from "@/components/ui/empty-state";
import { RecordSections, recordGrid, Val, type Section as RecordSection } from "@/components/RecordSections";
import { SiblingCheck } from "@/components/SiblingCheck";
import { Badge } from "@/components/ui/badge";
import { Tag } from "@/components/ui/tag";
import { Hint } from "@/components/ui/help";
import { CHECK_ROLE } from "@/components/ui/status-roles";
import {
  correctAction,
  saveConfirmAction,
  saveDocumentsAction,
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
import { DocumentsSection, documentUrls } from "@/components/DocumentsSection";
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
    activeAreas(r.institutionId),
    suggestAdmissionNo(r.academicYearId, r.institutionId),
    signedUrl("photos", r.photoPath ?? r.recordPhoto), // an answer without a new one keeps the child's
  ]);
  const docs = documentUrls("application", r.id, r);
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
  const save = (section: RecordSection) => saveSectionAction.bind(null, r.id, section);
  const unlock = (section: RecordSection) => unlockAction.bind(null, "application", section, r.id);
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
      {/* an answer is of the student it was sent for, whatever was corrected on the record since */}
      {!r.studentId && !sameChild(owner, { fullName: r.studentName, dob: r.dob }) && (
        <Badge role="warning">Not this child?</Badge>
      )}
    </span>
  );

  const confirmView = (
    <dl className={`${recordGrid} sm:grid-cols-2`} data-testid="officer-confirms">
      <Val label="Program and grade">
        {r.programName}, <span className="whitespace-nowrap">{formatGrade(r.gradeName)}</span>
      </Val>
      <Val label="Admission type">{formatAdmissionType(r.admissionType)}</Val>
      <Val label="Admission number">
        {r.admissionNo && (
          <>
            {r.admissionNo}{" "}
            {open && (
              <span title={conflict?.message}>
                <Badge role={conflict ? CHECK_ROLE.Taken : CHECK_ROLE.Unique}>{conflict ? "Taken" : "Unique"}</Badge>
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
    <Page template="record" className="grid gap-4">
      <ReviewHeader review={r} feesHref={enrolmentId && `/fee-collection/${enrolmentId}`} />
      <div className="grid gap-5 lg:grid-cols-3">
        <div className="grid content-start gap-5 lg:col-span-2">
          {/* the form's photo (Q16), as on screen 12; a decided form's photo is the student's */}
          <RecordSections
            r={r}
            areas={activeAreaList}
            save={save}
            unlock={unlock}
            closed={!open}
            transport="asked"
            lead={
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
                    <Tag>Photo missing</Tag>
                  )
                }
                fields={
                  <Field label="Photo" required>
                    <FileInput name="photo" accept="image/jpeg,image/png,image/webp" required />
                    <input type="hidden" name="version" value={r.version} />
                  </Field>
                }
              />
            }
          />
          <DocumentsSection
            urls={docs}
            closed={!open}
            version={r.version}
            onSave={saveDocumentsAction.bind(null, r.id)}
            onUnlock={unlockAction.bind(null, "application", "documents", r.id)}
          />
        </div>

        {/* on a phone what the decision rests on comes before the form itself */}
        <div className="grid content-start gap-5 max-md:order-first">
          {open && confirmed ? (
            <LockSection
              title="Officer confirms"
              grid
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
            // confirmed on the Fees tab, with approval (13e.3)
            <Section title="Officer confirms">
              <EmptyState>Not confirmed yet. This is done on Fees, before approval.</EmptyState>
            </Section>
          )}

          <Section
            title="Sibling verification"
            hint={
              <Hint label="Sibling verification">
                Applies when the sibling joined Raiz earlier and has a place in this form&apos;s school year; age is not
                checked. Not in the search? Choose Verified without picking anyone: it is recorded as checked by hand.
              </Hint>
            }
          >
            <SiblingCheck
              formId={r.id}
              academicYearId={r.academicYearId}
              claimText={r.siblingClaimed ? r.siblingClaimText : null}
              claimed={r.siblingClaimed}
              verdict={r.siblingVerdict}
              sibling={r.sibling}
              closed={!open}
              emailDiffers={r.siblingEmail}
            />
          </Section>

          <Section
            title="Checks"
            hint={<Hint label="Checks">These warn rather than block, except a duplicate admission number.</Hint>}
          >
            <ul className="flex flex-col" data-testid="checks">
              {checks.map((c) => (
                <li
                  key={c.key}
                  className="flex items-center justify-between gap-3 border-t py-2 text-sm first:border-t-0 max-md:border-t-0"
                >
                  <span>{c.label}</span>
                  <span>
                    <Badge role={CHECK_ROLE[c.value as keyof typeof CHECK_ROLE] ?? (c.ok ? "success" : "warning")}>
                      {c.value}
                    </Badge>
                  </span>
                </li>
              ))}
            </ul>
          </Section>
        </div>
      </div>
    </Page>
  );
}
