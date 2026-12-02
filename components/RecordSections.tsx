import type { ReactNode } from "react";
import { Radio } from "@/components/ui/radio";
import { DateField } from "@/components/ui/date-field";
import { Input as Control, Textarea } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { localPhone, PhoneInput } from "@/components/Field";
import { Field } from "@/components/ui/field";
import { inputVariants } from "@/components/ui/input";
import { LockSection } from "@/components/LockSection";
import { Badge } from "@/components/ui/badge";
import { CHECK_ROLE } from "@/components/ui/status-roles";
import type { ActionResult } from "@/lib/actions/auth";
import { today } from "@/lib/db/applications";
import type { Parent, RecordData } from "@/lib/db/students";
import type { Section } from "@/lib/validators/review";
import { Empty } from "@/components/ui/empty";
import { formatDate, formatPhone } from "@/lib/format";

const empty = (v: ReactNode) => v === null || v === undefined || v === "";

/** A labelled value of a locked record; an empty one is a faint dash, so a sparse card reads quietly. */
export const Val = ({ label, children, wide }: { label: string; children: ReactNode; wide?: boolean }) => (
  <div className={wide ? "sm:col-span-full" : undefined}>
    <dt className="text-xs text-muted-foreground">{label}</dt>
    <dd className={`mt-0.5 break-words ${empty(children) ? "text-muted-foreground" : "font-medium"}`}>
      {empty(children) ? <Empty /> : children}
    </dd>
  </div>
);
/** The grid of a locked record's values. */
export const recordGrid = "grid grid-cols-1 gap-x-6 gap-y-4 text-[0.9375rem]";
const Grid = ({ children }: { children: ReactNode }) => <dl className={`${recordGrid} sm:grid-cols-3`}>{children}</dl>;
const Input = (p: Omit<React.InputHTMLAttributes<HTMLInputElement>, "size"> & { label: string; name: string }) => {
  const { label, type, ...rest } = p;
  return (
    <Field label={label} required={p.required}>
      {type === "date" ? <DateField {...rest} /> : <Control type={type} {...rest} />}
    </Field>
  );
};
/** A phone behind the switch: typed without its code, like the parent form (owner, 23 Nov 2026). */
const Phone = ({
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

/**
 * The Student, Father, Mother and "Previous school · medical · residence" sections, each a record behind the switch.
 * `transport`: screen 5 asks it; the student record shows it (it would change a frozen fee plan, requirements §5).
 */
export function RecordSections({
  r,
  areas,
  save,
  unlock,
  closed = false,
  transport,
}: {
  r: RecordData;
  areas: { id: string; name: string }[];
  save: (section: Section) => (data: FormData) => Promise<ActionResult>;
  unlock: (section: Section) => () => Promise<ActionResult>;
  closed?: boolean;
  transport: "asked" | "shown";
}) {
  const version = <input type="hidden" name="version" value={r.version} />;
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
        closed={closed}
        onUnlock={unlock(who)}
        onSave={save(who)}
        view={
          <dl className={`${recordGrid} sm:grid-cols-2`}>
            <Val label="Name" wide>
              {v("Name")}
            </Val>
            <Val label="Profession">{v("Profession")}</Val>
            <Val label="Mobile">{v("Mobile") && formatPhone(v("Mobile")!)}</Val>
            <Val label="WhatsApp">{v("Whatsapp") && formatPhone(v("Whatsapp")!)}</Val>
            <Val label="Email">{v("Email")}</Val>
          </dl>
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

  return (
    <>
      <LockSection
        title="Student"
        closed={closed}
        onUnlock={unlock("student")}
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
                  <Badge role={idValid ? CHECK_ROLE.Valid : CHECK_ROLE.Expired}>{idValid ? "Valid" : "Expired"}</Badge>
                </>
              )}
            </Val>
            <Val label="Mobile">{r.mobile && formatPhone(r.mobile)}</Val>
            <Val label="WhatsApp">{r.whatsapp && formatPhone(r.whatsapp)}</Val>
            <Val label="Email">{r.email}</Val>
          </Grid>
        }
        fields={
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            {version}
            <Input label="Name" name="studentName" defaultValue={r.studentName} required />
            <Input label="Date of birth" name="dob" type="date" defaultValue={r.dob} required />
            <Field label="Gender">
              <Select name="gender" defaultValue={r.gender}>
                <option value="girl">Girl</option>
                <option value="boy">Boy</option>
              </Select>
            </Field>
            <Input
              label="Nationality & state"
              name="nationalityState"
              defaultValue={r.nationalityState ?? ""}
              required
            />
            <Input label="Emirates ID" name="emiratesId" inputMode="numeric" defaultValue={r.emiratesId ?? ""} />
            <Input label="Valid to" name="emiratesIdValidTo" type="date" defaultValue={r.emiratesIdValidTo ?? ""} />
            <Phone label="Mobile" name="mobile" value={r.mobile} required />
            <Phone label="WhatsApp" name="whatsapp" value={r.whatsapp} />
            <Input label="Email" name="email" type="email" defaultValue={r.email ?? ""} required />
          </div>
        }
      />
      <div className="grid gap-5 sm:grid-cols-2">
        {parent("father", "Father")}
        {parent("mother", "Mother")}
      </div>
      <LockSection
        title="Previous school · medical · residence"
        closed={closed}
        onUnlock={unlock("school")}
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
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            {version}
            <Input label="Previous school" name="previousSchool" defaultValue={r.previousSchool ?? ""} />
            <Input label="Completed class" name="completedClass" defaultValue={r.completedClass ?? ""} />
            <Input label="Country of school" name="schoolCountry" defaultValue={r.schoolCountry ?? ""} />
            <Input label="Curriculum" name="curriculum" defaultValue={r.curriculum ?? ""} />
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
            <Input label="Villa details" name="villaDetails" defaultValue={r.villaDetails ?? ""} required />
            {transport === "asked" ? (
              <fieldset className="flex flex-col gap-1.5 text-sm">
                <legend className="mb-1.5 font-medium">Transport</legend>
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
            {(transport === "asked" || r.transportOptIn) && (
              <Input label="Drop / pickup point" name="pickupPoint" defaultValue={r.pickupPoint ?? ""} />
            )}
            <Field label="Medical information">
              <Textarea name="medicalInfo" defaultValue={r.medicalInfo ?? ""} rows={2} />
            </Field>
          </div>
        }
      />
    </>
  );
}
