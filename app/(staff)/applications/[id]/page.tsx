import type { ReactNode } from "react";
import { ConfirmFields } from "@/components/ConfirmFields";
import { Field, inputClass } from "@/components/Field";
import { LockSection } from "@/components/LockSection";
import { OfficerConfirmForm } from "@/components/OfficerConfirmForm";
import { SiblingCheck } from "@/components/SiblingCheck";
import { confirmAction, saveConfirmAction, saveSectionAction } from "@/lib/actions/review";
import { sameChild } from "@/lib/applications/admission-no";
import { computeChecks } from "@/lib/applications/checks";
import { today } from "@/lib/db/applications";
import { db } from "@/lib/db/client";
import { activeAreas, gradeChoices, numberConflict, numberOwner, suggestAdmissionNo } from "@/lib/db/review";
import { formatDate } from "@/lib/format";
import { OPEN_STATUSES } from "@/lib/workflows/transitions";
import { ReviewHeader } from "./header";
import { loadReview } from "./load";

const tag = (ok: boolean) =>
  `rounded px-2 py-0.5 text-xs ${ok ? "bg-green-100 text-green-900" : "bg-red-100 text-red-900"}`;

/** A labelled value of a locked record. */
const Val = ({ label, children, wide }: { label: string; children: ReactNode; wide?: boolean }) => (
  <div className={wide ? "sm:col-span-full" : undefined}>
    <dt className="text-xs text-neutral-500">{label}</dt>
    <dd className="break-words">{children === null || children === "" ? "—" : children}</dd>
  </div>
);
const Grid = ({ children }: { children: ReactNode }) => (
  <dl className="grid grid-cols-1 gap-3 text-sm sm:grid-cols-3">{children}</dl>
);
const Input = (p: React.InputHTMLAttributes<HTMLInputElement> & { label: string; name: string }) => {
  const { label, ...rest } = p;
  return (
    <Field label={label}>
      <input {...rest} className={inputClass} />
    </Field>
  );
};
const yesNo = (v: boolean) => (v ? "Yes" : "No");

export default async function ReviewPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { review: r } = await loadReview(id);
  const open = OPEN_STATUSES.includes(r.status);
  const confirmed = r.admissionNo !== null;
  const [activeGrades, activeAreaList, suggestion] = await Promise.all([
    gradeChoices(r.institutionId),
    activeAreas(),
    suggestAdmissionNo(r.academicYearId),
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
  const areas = activeAreaList.some((a) => a.id === r.areaId)
    ? activeAreaList
    : [{ id: r.areaId, name: r.areaName }, ...activeAreaList];
  const checks = computeChecks(r);
  const save = (section: "student" | "father" | "mother" | "school") => saveSectionAction.bind(null, r.id, section);
  const version = <input type="hidden" name="version" value={r.version} />;
  const confirmFields = {
    version: r.version,
    grades,
    gradeId: r.gradeId,
    admissionType: r.admissionType,
    admissionNo:
      r.admissionNo ??
      (r.admissionType === "re_registration" ? (r.claimedAdmissionNo ?? "").trim().toUpperCase() : suggestion),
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
        <span className="rounded bg-yellow-100 px-2 py-0.5 text-yellow-900">Not this child?</span>
      )}
    </span>
  );
  const idValid = r.emiratesIdValidTo !== null && r.emiratesIdValidTo >= today();

  const parent = (who: "father" | "mother", title: string) => {
    const k = (f: string) => `${who}${f}` as const;
    const v = (f: "Name" | "Profession" | "Mobile" | "Whatsapp" | "Email") => r[`${who}${f}`];
    return (
      <LockSection
        title={title}
        closed={!open}
        onSave={save(who)}
        view={
          <dl className="grid grid-cols-1 gap-3 text-sm sm:grid-cols-2">
            <Val label="Name" wide>
              {v("Name")}
            </Val>
            <Val label="Profession">{v("Profession")}</Val>
            <Val label="Mobile">{v("Mobile")}</Val>
            <Val label="WhatsApp">{v("Whatsapp")}</Val>
            <Val label="Email">{v("Email")}</Val>
          </dl>
        }
        fields={
          <>
            {version}
            <Input label="Name" name={k("Name")} defaultValue={v("Name") ?? ""} />
            <Input label="Profession" name={k("Profession")} defaultValue={v("Profession") ?? ""} />
            <Input label="Mobile" name={k("Mobile")} type="tel" defaultValue={v("Mobile") ?? ""} />
            <Input label="WhatsApp" name={k("Whatsapp")} type="tel" defaultValue={v("Whatsapp") ?? ""} />
            <Input label="Email" name={k("Email")} type="email" defaultValue={v("Email") ?? ""} />
          </>
        }
      />
    );
  };

  return (
    <div className="grid gap-4">
      <ReviewHeader review={r} showContinue={!confirmed} />
      <div className="grid gap-4 lg:grid-cols-3">
        <div className="grid content-start gap-4 lg:col-span-2">
          <LockSection
            title="Student"
            closed={!open}
            onSave={save("student")}
            view={
              <Grid>
                <Val label="Name">{r.studentName}</Val>
                <Val label="Date of birth">{formatDate(r.dob)}</Val>
                <Val label="Gender">{r.gender === "girl" ? "Girl" : "Boy"}</Val>
                <Val label="Nationality & state">{r.nationalityState}</Val>
                <Val label="Emirates ID">{r.emiratesId}</Val>
                <Val label="Valid to">
                  {r.emiratesIdValidTo && (
                    <>
                      {formatDate(r.emiratesIdValidTo)}{" "}
                      <span className={tag(idValid)}>{idValid ? "Valid" : "Expired"}</span>
                    </>
                  )}
                </Val>
                <Val label="Mobile">{r.mobile}</Val>
                <Val label="WhatsApp">{r.whatsapp}</Val>
                <Val label="Email">{r.email}</Val>
              </Grid>
            }
            fields={
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                {version}
                <Input label="Name" name="studentName" defaultValue={r.studentName} required />
                <Input label="Date of birth" name="dob" type="date" defaultValue={r.dob} required />
                <Field label="Gender">
                  <select name="gender" defaultValue={r.gender} className={inputClass}>
                    <option value="girl">Girl</option>
                    <option value="boy">Boy</option>
                  </select>
                </Field>
                <Input label="Nationality & state" name="nationalityState" defaultValue={r.nationalityState} required />
                <Input label="Emirates ID" name="emiratesId" inputMode="numeric" defaultValue={r.emiratesId ?? ""} />
                <Input label="Valid to" name="emiratesIdValidTo" type="date" defaultValue={r.emiratesIdValidTo ?? ""} />
                <Input label="Mobile" name="mobile" type="tel" defaultValue={r.mobile} required />
                <Input label="WhatsApp" name="whatsapp" type="tel" defaultValue={r.whatsapp ?? ""} />
                <Input label="Email" name="email" type="email" defaultValue={r.email} required />
              </div>
            }
          />
          <div className="grid gap-4 sm:grid-cols-2">
            {parent("father", "Father")}
            {parent("mother", "Mother")}
          </div>
          <LockSection
            title="Previous school · medical · residence"
            closed={!open}
            onSave={save("school")}
            view={
              <Grid>
                <Val label="Previous school">{r.previousSchool}</Val>
                <Val label="Completed class">{r.completedClass}</Val>
                <Val label="Country of school">{r.schoolCountry}</Val>
                <Val label="Curriculum">{r.curriculum}</Val>
                <Val label="Area">{r.areaName}</Val>
                <Val label="Villa details">{r.villaDetails}</Val>
                <Val label="Transport">{yesNo(r.transportOptIn)}</Val>
                <Val label="Drop / pickup point">{r.pickupPoint}</Val>
                <Val label="Medical information" wide>
                  {r.medicalInfo}
                </Val>
              </Grid>
            }
            fields={
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                {version}
                <Input label="Previous school" name="previousSchool" defaultValue={r.previousSchool} />
                <Input label="Completed class" name="completedClass" defaultValue={r.completedClass} />
                <Input label="Country of school" name="schoolCountry" defaultValue={r.schoolCountry ?? ""} />
                <Input label="Curriculum" name="curriculum" defaultValue={r.curriculum ?? ""} />
                <Field label="Area">
                  <select name="areaId" defaultValue={r.areaId} className={inputClass}>
                    {areas.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.name}
                      </option>
                    ))}
                  </select>
                </Field>
                <Input label="Villa details" name="villaDetails" defaultValue={r.villaDetails} required />
                <fieldset className="flex flex-col gap-1 text-sm">
                  <legend className="text-neutral-500">Transport</legend>
                  <div className="flex gap-4">
                    <label className="flex items-center gap-2">
                      <input type="radio" name="transportOptIn" value="yes" defaultChecked={r.transportOptIn} /> Yes
                    </label>
                    <label className="flex items-center gap-2">
                      <input type="radio" name="transportOptIn" value="no" defaultChecked={!r.transportOptIn} /> No
                    </label>
                  </div>
                </fieldset>
                <Input label="Drop / pickup point" name="pickupPoint" defaultValue={r.pickupPoint ?? ""} />
                <Field label="Medical information">
                  <textarea name="medicalInfo" defaultValue={r.medicalInfo} rows={2} className={inputClass} />
                </Field>
              </div>
            }
          />
        </div>

        <div className="grid content-start gap-4">
          {confirmed || !open ? (
            <LockSection
              title="Officer confirms"
              closed={!open}
              onSave={saveConfirmAction.bind(null, r.id)}
              view={
                <dl className="grid grid-cols-1 gap-3 text-sm sm:grid-cols-2" data-testid="officer-confirms">
                  <Val label="Program · grade">
                    {r.programName} · {r.gradeName}
                  </Val>
                  <Val label="Admission type">{r.admissionType === "new" ? "New admission" : "Re-registration"}</Val>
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
              }
              fields={<ConfirmFields {...confirmFields} numberNote={ownerNote} />}
            />
          ) : (
            <section className="rounded border p-4">
              <h2 className="mb-3 font-medium">Officer confirms</h2>
              <OfficerConfirmForm action={confirmAction.bind(null, r.id)} {...confirmFields} numberNote={ownerNote} />
            </section>
          )}

          <section className="rounded border p-4">
            <h2 className="mb-3 font-medium">Sibling verification</h2>
            <SiblingCheck
              formId={r.id}
              claimText={r.siblingClaimed ? r.siblingClaimText : null}
              verdict={r.siblingVerdict}
              sibling={r.sibling}
              closed={!open}
            />
          </section>

          <section className="rounded border p-4">
            <h2 className="mb-3 font-medium">Checks</h2>
            <table className="w-full text-sm" data-testid="checks">
              <tbody>
                {checks.map((c) => (
                  <tr key={c.key} className="border-t first:border-t-0">
                    <td className="py-1">{c.label}</td>
                    <td className="py-1 text-right">
                      <span className={c.ok ? tag(true) : "rounded bg-yellow-100 px-2 py-0.5 text-xs text-yellow-900"}>
                        {c.value}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="mt-2 text-xs text-neutral-500">
              These warn rather than block, except a duplicate admission number.
            </p>
          </section>
        </div>
      </div>
    </div>
  );
}
