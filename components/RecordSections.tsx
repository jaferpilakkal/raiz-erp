import type { ReactNode } from "react";
import { Field, inputClass } from "@/components/Field";
import { LockSection } from "@/components/LockSection";
import type { ActionResult } from "@/lib/actions/auth";
import { today } from "@/lib/db/applications";
import type { RecordData } from "@/lib/db/students";
import { formatDate } from "@/lib/format";

const tag = (ok: boolean) =>
  `rounded px-2 py-0.5 text-xs ${ok ? "bg-green-100 text-green-900" : "bg-red-100 text-red-900"}`;

/** A labelled value of a locked record. */
export const Val = ({ label, children, wide }: { label: string; children: ReactNode; wide?: boolean }) => (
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

export type Section = "student" | "father" | "mother" | "school";

/**
 * The Student, Father, Mother and "Previous school · medical · residence" sections, each a record behind the switch.
 * `transport`: screen 5 asks it; the student record shows it (it would change a frozen fee plan, requirements §5).
 */
export function RecordSections({
  r,
  areas,
  save,
  closed = false,
  transport,
}: {
  r: RecordData;
  areas: { id: string; name: string }[];
  save: (section: Section) => (data: FormData) => Promise<ActionResult>;
  closed?: boolean;
  transport: "asked" | "shown";
}) {
  const version = <input type="hidden" name="version" value={r.version} />;
  const idValid = r.emiratesIdValidTo !== null && r.emiratesIdValidTo >= today();
  // an area switched off since stays selectable, so a save never changes it silently
  const areaChoices =
    r.areaId && !areas.some((a) => a.id === r.areaId) ? [{ id: r.areaId, name: r.areaName ?? "" }, ...areas] : areas;

  type Parent = "Name" | "Profession" | "Mobile" | "Whatsapp" | "Email";
  const parent = (who: "father" | "mother", title: string) => {
    const k = (f: Parent) => `${who}${f}` as const;
    const v = (f: Parent) => r[k(f)];
    return (
      <LockSection
        title={title}
        closed={closed}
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
    <>
      <LockSection
        title="Student"
        closed={closed}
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
            <Input
              label="Nationality & state"
              name="nationalityState"
              defaultValue={r.nationalityState ?? ""}
              required
            />
            <Input label="Emirates ID" name="emiratesId" inputMode="numeric" defaultValue={r.emiratesId ?? ""} />
            <Input label="Valid to" name="emiratesIdValidTo" type="date" defaultValue={r.emiratesIdValidTo ?? ""} />
            <Input label="Mobile" name="mobile" type="tel" defaultValue={r.mobile ?? ""} required />
            <Input label="WhatsApp" name="whatsapp" type="tel" defaultValue={r.whatsapp ?? ""} />
            <Input label="Email" name="email" type="email" defaultValue={r.email ?? ""} required />
          </div>
        }
      />
      <div className="grid gap-4 sm:grid-cols-2">
        {parent("father", "Father")}
        {parent("mother", "Mother")}
      </div>
      <LockSection
        title="Previous school · medical · residence"
        closed={closed}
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
            <Input label="Previous school" name="previousSchool" defaultValue={r.previousSchool ?? ""} />
            <Input label="Completed class" name="completedClass" defaultValue={r.completedClass ?? ""} />
            <Input label="Country of school" name="schoolCountry" defaultValue={r.schoolCountry ?? ""} />
            <Input label="Curriculum" name="curriculum" defaultValue={r.curriculum ?? ""} />
            <Field label="Area">
              <select name="areaId" defaultValue={r.areaId ?? ""} className={inputClass}>
                {!r.areaId && <option value="">Choose an area</option>}
                {areaChoices.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
              </select>
            </Field>
            <Input label="Villa details" name="villaDetails" defaultValue={r.villaDetails ?? ""} required />
            {transport === "asked" ? (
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
            ) : (
              <dl className="text-sm">
                <Val label="Transport">{yesNo(r.transportOptIn)}</Val>
              </dl>
            )}
            {(transport === "asked" || r.transportOptIn) && (
              <Input label="Drop / pickup point" name="pickupPoint" defaultValue={r.pickupPoint ?? ""} />
            )}
            <Field label="Medical information">
              <textarea name="medicalInfo" defaultValue={r.medicalInfo ?? ""} rows={2} className={inputClass} />
            </Field>
          </div>
        }
      />
    </>
  );
}
