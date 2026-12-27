import type { ReactNode } from "react";
import { Radio } from "@/components/ui/radio";
import { DateField } from "@/components/ui/date-field";
import { Input as Control, Textarea } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { localPhone, PhoneInput } from "@/components/PhoneInput";
import { Field } from "@/components/ui/field";
import { inputVariants } from "@/components/ui/input";
import { LockSection } from "@/components/LockSection";
import { Badge } from "@/components/ui/badge";
import { CHECK_ROLE } from "@/components/ui/status-roles";
import type { ActionResult } from "@/lib/actions/auth";
import { today } from "@/lib/db/applications";
import type { Parent, RecordData } from "@/lib/db/students";
import type { Section } from "@/lib/validators/review";
import { HEALTH_MAX } from "@/lib/validators/students";
import { DescriptionList } from "@/components/ui/description-list";
import { Empty } from "@/components/ui/empty";
import { formatDate, formatPhone } from "@/lib/format";

const empty = (v: ReactNode) => v === null || v === undefined || v === "";

/** A labelled value of a locked record; an empty one is a faint dash, so a sparse card reads quietly. On a phone a line, as DescriptionList's. */
export const Val = ({ label, children, wide }: { label: string; children: ReactNode; wide?: boolean }) => (
  <div className={wide ? "sm:col-span-full" : "max-md:flex max-md:items-baseline max-md:justify-between max-md:gap-6"}>
    <dt className="text-xs text-muted-foreground max-md:shrink-0 max-md:text-sm">{label}</dt>
    <dd
      className={`mt-1 min-w-0 break-words ${wide ? "" : "max-md:text-right"} ${empty(children) ? "text-muted-foreground" : ""}`}
    >
      {empty(children) ? <Empty /> : children}
    </dd>
  </div>
);
/** The grid of a locked record's values. */
export const recordGrid = "grid grid-cols-1 gap-x-6 gap-y-4 text-sm";
const Input = (p: Omit<React.InputHTMLAttributes<HTMLInputElement>, "size"> & { label: string; name: string }) => {
  const { label, type, ...rest } = p;
  return (
    <Field label={label} required={p.required}>
      {type === "date" ? <DateField {...rest} /> : <Control type={type} {...rest} />}
    </Field>
  );
};
/** A phone behind the switch: typed without its code, like the parent form (owner, 23 Nov 2026). */
export const Phone = ({
  label,
  name,
  value,
  required,
}: {
  label: string;
  name: string;
  value: string | null;
  required?: boolean;
}) => (
  <Field label={label} htmlFor={`phone-${name}`} required={required}>
    <PhoneInput
      id={`phone-${name}`}
      name={name}
      defaultValue={localPhone(value)}
      required={required}
      className={inputVariants()}
    />
  </Field>
);
const yesNo = (v: boolean) => (v ? "Yes" : "No");

export type { Section };

/** Health (T12) on the student's page: its own switch, closed for who may only read and once the child has left. */
export function HealthSection({
  health,
  version,
  closed,
  save,
  unlock,
}: {
  health: { conditions: string | null; allergies: string | null; medication: string | null; notes: string | null };
  version: number;
  closed: boolean;
  save: (data: FormData) => Promise<ActionResult>;
  unlock: () => Promise<ActionResult>;
}) {
  const parts = [
    { label: "Conditions", name: "healthConditions", value: health.conditions },
    { label: "Allergies", name: "healthAllergies", value: health.allergies },
    { label: "Medication", name: "healthMedication", value: health.medication },
    { label: "Notes", name: "healthNotes", value: health.notes },
  ] as const;
  return (
    <LockSection
      title="Health"
      fold
      summary={
        parts
          .filter((p) => p.value)
          .map((p) => `${p.label}: ${p.value}`)
          .join(", ") || "Nothing entered"
      }
      closed={closed}
      grid
      onUnlock={unlock}
      onSave={save}
      view={
        <div className="grid gap-3">
          <DescriptionList columns={2} items={parts.map(({ label, value }) => ({ label, value }))} />
          <p className="text-xs text-muted-foreground">Starts from the medical answers on the admission form.</p>
        </div>
      }
      fields={
        <>
          <input type="hidden" name="version" value={version} />
          {parts.map((p) => (
            <Field key={p.name} label={p.label}>
              <Textarea name={p.name} defaultValue={p.value ?? ""} rows={2} maxLength={HEALTH_MAX[p.name]} />
            </Field>
          ))}
        </>
      }
    />
  );
}

/** The form's medical answer; allergies and medication are asked apart only when it re-registers a child (`studentId`). */
type FormHealth = {
  medicalInfo: string | null;
  studentId: string | null;
  healthAllergies: string | null;
  healthMedication: string | null;
};

/**
 * The Student, Father, Mother and "Previous school, medical and residence" sections, each a record behind the switch.
 * `transport`: screen 5 asks it; the student record shows it (it would change a frozen fee plan, requirements §5; with
 * the bus, the area and the pick-up point are read only there too, stage 3 gap 17),
 * and keeps medical details under Health (`HealthSection`), so its last section is "Previous school and residence".
 */
export function RecordSections({
  areas,
  save,
  unlock,
  closed = false,
  parentsClosed = closed,
  lead,
  ...record
}: ({ transport: "asked"; r: RecordData & FormHealth } | { transport: "shown"; r: RecordData }) & {
  areas: { id: string; name: string }[];
  save: (section: Section) => (data: FormData) => Promise<ActionResult>;
  unlock: (section: Section) => () => Promise<ActionResult>;
  closed?: boolean;
  /** Father and Mother are the family's, which another office may hold while this one holds the child (screen 12). */
  parentsClosed?: boolean;
  /** A section drawn above Student (Details: the photo). */
  lead?: ReactNode;
}) {
  const { r, transport } = record;
  const medical = record.transport === "asked" ? record.r : null; // the form's own answer
  // the area and the pick-up point are Transportation's while the child rides, and the office's again after a stop
  const rides = transport === "shown" && r.transportOptIn && (!r.transportUntil || r.transportUntil >= today());
  // on the student's page the Email is the family's login, changed on the family's record (stage 4, task 3.2)
  const ofFamily = r.familyVersion !== undefined;
  const version = (
    <>
      <input type="hidden" name="version" value={r.version} />
      {ofFamily && (
        <>
          <input type="hidden" name="familyId" value={r.familyId} />
          <input type="hidden" name="familyVersion" value={r.familyVersion} />
        </>
      )}
    </>
  );
  const idValid = r.emiratesIdValidTo !== null && r.emiratesIdValidTo >= today();
  // an area switched off since stays selectable, so a save never changes it silently
  const areaChoices =
    r.areaId && !areas.some((a) => a.id === r.areaId) ? [{ id: r.areaId, name: r.areaName ?? "" }, ...areas] : areas;

  const parent = (who: "father" | "mother", title: string) => {
    const k = (f: Parent) => `${who}${f}` as const;
    const v = (f: Parent) => r[k(f)];
    return (
      <LockSection
        title={title}
        fold
        summary={[v("Name"), v("Mobile") && formatPhone(v("Mobile")!)].filter(Boolean).join(", ") || "Not given"}
        closed={parentsClosed}
        grid
        onUnlock={unlock(who)}
        onSave={save(who)}
        view={
          <DescriptionList
            columns={2}
            items={[
              { label: "Name", value: v("Name") },
              { label: "Profession", value: v("Profession") },
              { label: "Mobile", value: v("Mobile") && formatPhone(v("Mobile")!) },
              { label: "WhatsApp", value: v("Whatsapp") && formatPhone(v("Whatsapp")!) },
              { label: "Email", value: v("Email") },
            ]}
          />
        }
        fields={
          <>
            {version}
            <Input label="Name" name={k("Name")} defaultValue={v("Name") ?? ""} />
            <Input label="Profession" name={k("Profession")} defaultValue={v("Profession") ?? ""} />
            <Phone label="Mobile" name={k("Mobile")} value={v("Mobile")} />
            <Phone label="WhatsApp" name={k("Whatsapp")} value={v("Whatsapp")} />
            <Input label="Email" name={k("Email")} type="email" defaultValue={v("Email") ?? ""} />
          </>
        }
      />
    );
  };

  const student = (
    <LockSection
      title="Student"
      closed={closed}
      grid
      onUnlock={unlock("student")}
      onSave={save("student")}
      view={
        <DescriptionList
          columns={3}
          items={[
            { label: "Name", value: r.studentName },
            { label: "Date of birth", value: formatDate(r.dob) },
            { label: "Gender", value: r.gender === "girl" ? "Girl" : "Boy" },
            { label: "Nationality & state", value: r.nationalityState },
            { label: "Emirates ID", value: r.emiratesId },
            {
              label: "Valid to",
              value: r.emiratesIdValidTo && (
                <>
                  {formatDate(r.emiratesIdValidTo)}{" "}
                  <Badge role={idValid ? CHECK_ROLE.Valid : CHECK_ROLE.Expired}>{idValid ? "Valid" : "Expired"}</Badge>
                </>
              ),
            },
            { label: "Mobile", value: r.mobile && formatPhone(r.mobile) },
            { label: "WhatsApp", value: r.whatsapp && formatPhone(r.whatsapp) },
            { label: "Email", value: r.email },
          ]}
        />
      }
      fields={
        <>
          <input type="hidden" name="version" value={r.version} />
          <Input label="Name" name="studentName" defaultValue={r.studentName} required />
          <Input label="Date of birth" name="dob" type="date" defaultValue={r.dob} required />
          <Field label="Gender">
            <Select name="gender" defaultValue={r.gender}>
              <option value="girl">Girl</option>
              <option value="boy">Boy</option>
            </Select>
          </Field>
          <Input label="Nationality & state" name="nationalityState" defaultValue={r.nationalityState ?? ""} required />
          <Input label="Emirates ID" name="emiratesId" inputMode="numeric" defaultValue={r.emiratesId ?? ""} />
          <Input label="Valid to" name="emiratesIdValidTo" type="date" defaultValue={r.emiratesIdValidTo ?? ""} />
          <Phone label="Mobile" name="mobile" value={r.mobile} required />
          <Phone label="WhatsApp" name="whatsapp" value={r.whatsapp} />
          {ofFamily ? (
            <dl className={recordGrid}>
              <Val label="Email">{r.email}</Val>
            </dl>
          ) : (
            <Input label="Email" name="email" type="email" defaultValue={r.email ?? ""} required />
          )}
        </>
      }
    />
  );

  return (
    <>
      {lead}
      {student}
      <div className="grid gap-5 sm:grid-cols-2">
        {parent("father", "Father")}
        {parent("mother", "Mother")}
      </div>
      <LockSection
        title={medical ? "Previous school, medical and residence" : "Previous school and residence"}
        fold
        summary={[r.previousSchool, r.areaName].filter(Boolean).join(", ") || undefined}
        closed={closed}
        grid
        onUnlock={unlock("school")}
        onSave={save("school")}
        view={
          <DescriptionList
            columns={3}
            items={[
              { label: "Previous school", value: r.previousSchool },
              { label: "Completed class", value: r.completedClass },
              { label: "Country of school", value: r.schoolCountry },
              { label: "Curriculum", value: r.curriculum },
              { label: "Area", value: r.areaName },
              { label: "Villa details", value: r.villaDetails },
              { label: "Transport", value: yesNo(r.transportOptIn) },
              { label: "Drop / pickup point", value: r.pickupPoint },
              ...(medical ? [{ label: "Medical information", value: medical.medicalInfo }] : []),
              // asked apart when a child is re-registered (Y4)
              ...(medical?.studentId
                ? [
                    { label: "Allergies", value: medical.healthAllergies },
                    { label: "Medication", value: medical.healthMedication },
                  ]
                : []),
            ]}
          />
        }
        fields={
          <>
            {version}
            <Input label="Previous school" name="previousSchool" defaultValue={r.previousSchool ?? ""} />
            <Input label="Completed class" name="completedClass" defaultValue={r.completedClass ?? ""} />
            <Input label="Country of school" name="schoolCountry" defaultValue={r.schoolCountry ?? ""} />
            <Input label="Curriculum" name="curriculum" defaultValue={r.curriculum ?? ""} />
            {rides ? (
              <dl className={recordGrid}>
                <Val label="Area">{r.areaName}</Val>
              </dl>
            ) : (
              <Field label="Area">
                <Select name="areaId" defaultValue={r.areaId ?? ""}>
                  {!r.areaId && <option value="">Choose an area</option>}
                  {areaChoices.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name}
                    </option>
                  ))}
                </Select>
              </Field>
            )}
            <Input label="Villa details" name="villaDetails" defaultValue={r.villaDetails ?? ""} required />
            {transport === "asked" ? (
              <fieldset className="flex flex-col gap-2 text-sm">
                <legend className="mb-2 font-semibold">Transport</legend>
                <div className="flex gap-6">
                  <Radio label="Yes" name="transportOptIn" value="yes" defaultChecked={r.transportOptIn} />
                  <Radio label="No" name="transportOptIn" value="no" defaultChecked={!r.transportOptIn} />
                </div>
              </fieldset>
            ) : (
              <dl className={recordGrid}>
                <Val label="Transport">{yesNo(r.transportOptIn)}</Val>
              </dl>
            )}
            {transport === "asked" && (
              <Input label="Drop / pickup point" name="pickupPoint" defaultValue={r.pickupPoint ?? ""} />
            )}
            {rides && (
              <dl className={recordGrid}>
                <Val label="Drop / pickup point">{r.pickupPoint}</Val>
              </dl>
            )}
            {medical && (
              <Field label="Medical information" className="col-span-full">
                <Textarea name="medicalInfo" defaultValue={medical.medicalInfo ?? ""} rows={2} />
              </Field>
            )}
          </>
        }
      />
    </>
  );
}
