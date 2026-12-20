import { DocumentUpload } from "@/components/DocumentUpload";
import { localPhone, PhoneInput } from "@/components/PhoneInput";
import { DateField } from "@/components/ui/date-field";
import { Field } from "@/components/ui/field";
import { FileInput } from "@/components/ui/file-input";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import type { HrListItem, StaffFileRow } from "@/lib/db/hr/staff";
import type { StaffRecord } from "@/lib/db/hr/staff";
import { formatIban } from "@/lib/format";
import { CONTRACT_TYPE, FILE_KINDS, FILE_LABEL, GENDER, type StaffFileKind } from "@/lib/hr/labels";

// The fields of a staff record, the same on Add a staff member (H4) and behind each switch of the profile (H3).

type Member = Partial<StaffRecord>;

const Options = ({ of }: { of: [string, string][] }) =>
  of.map(([value, label]) => (
    <option key={value} value={value}>
      {label}
    </option>
  ));

/** The list's lines in use, and the one the record has even when it is switched off by now. */
const choices = (lists: HrListItem[], kind: HrListItem["kind"], current?: string | null) =>
  lists.filter((i) => i.kind === kind && (i.isActive || i.id === current)).map((i): [string, string] => [i.id, i.name]);

export function PersonFields({ r = {} }: { r?: Member }) {
  return (
    <>
      <Field label="Full name" required>
        <Input name="fullName" defaultValue={r.fullName} maxLength={120} required />
      </Field>
      <Field label="Date of birth" required>
        <DateField name="dob" defaultValue={r.dob ?? ""} required />
      </Field>
      <Field label="Gender" required>
        <Select name="gender" defaultValue={r.gender ?? ""} required>
          <option value="">Choose</option>
          <Options of={Object.entries(GENDER)} />
        </Select>
      </Field>
      <Field label="Nationality" required>
        <Input name="nationality" defaultValue={r.nationality ?? ""} maxLength={80} required />
      </Field>
      <Field label="Mobile" htmlFor="staff-mobile" required>
        <PhoneInput id="staff-mobile" name="mobile" defaultValue={localPhone(r.mobile)} required />
      </Field>
      <Field label="Emergency contact number" hint="A number abroad starts with + and its country code" required>
        <Input
          name="emergencyMobile"
          type="tel"
          defaultValue={localPhone(r.emergencyMobile)}
          placeholder="50 000 0000"
          required
        />{" "}
        {/* prettier-ignore */}
      </Field>
      <Field label="Email" hint="Needed only for a login">
        <Input name="email" type="email" defaultValue={r.email ?? ""} maxLength={200} />
      </Field>
      <Field label="Photo" hint="JPEG, PNG or WebP, up to 2 MB">
        <FileInput name="photo" accept="image/jpeg,image/png,image/webp" />
      </Field>
    </>
  );
}

/** `employer` is named on Add, where no heading does. */
export function JobFields({ r = {}, lists, employer }: { r?: Member; lists: HrListItem[]; employer?: string }) {
  return (
    <>
      <Field label="Job title" required>
        <Select name="jobTitleId" defaultValue={r.jobTitleId ?? ""} required>
          <option value="">Choose</option>
          <Options of={choices(lists, "job_title", r.jobTitleId)} />
        </Select>
      </Field>
      <Field label="Department" required>
        <Select name="departmentId" defaultValue={r.departmentId ?? ""} required>
          <option value="">Choose</option>
          <Options of={choices(lists, "department", r.departmentId)} />
        </Select>
      </Field>
      {employer && (
        <Field label="Employed by">
          <span className="py-1 font-normal">{employer}</span>
        </Field>
      )}
      <Field label="Joining date" required>
        <DateField name="joinedOn" defaultValue={r.joinedOn ?? ""} required />
      </Field>
      <Field label="Contract type">
        <Select name="contractType" defaultValue={r.contractType ?? ""}>
          <option value="">Choose</option>
          <Options of={Object.entries(CONTRACT_TYPE)} />
        </Select>
      </Field>
      <Field label="Probation ends">
        <DateField name="probationEnds" defaultValue={r.probationEnds ?? ""} />
      </Field>
      <Field label="Contract ends">
        <DateField name="contractEnds" defaultValue={r.contractEnds ?? ""} />
      </Field>
      <Field label="Ministry person number" hint="14 digits, on the labour card; add it once it arrives">
        <Input name="ministryNo" defaultValue={r.ministryNo ?? ""} inputMode="numeric" maxLength={20} />
      </Field>
    </>
  );
}

/** An employment from before Raiz kept salaries: its dates alone, behind the Job switch (H3). */
export function EarlierFields({ institutions }: { institutions: { id: string; name: string }[] }) {
  return (
    <fieldset className="grid gap-3 border-t border-border pt-4 sm:col-span-2 sm:grid-cols-3">
      <legend className="sr-only">An earlier employment, from before Raiz kept salaries</legend>
      <p className="text-sm text-muted-foreground sm:col-span-3">
        An earlier employment from before Raiz kept salaries, if there was one. Only its dates are kept.
      </p>
      <Field label="Institution">
        <Select name="earlierInstitution" defaultValue="">
          <option value="">None</option>
          <Options of={institutions.map((i) => [i.id, i.name])} />
        </Select>
      </Field>
      <Field label="First day">
        <DateField name="earlierFrom" />
      </Field>
      <Field label="Last day">
        <DateField name="earlierTo" />
      </Field>
    </fieldset>
  );
}

export function BankFields({ r = {} }: { r?: Member }) {
  return (
    <>
      <Field label="Bank" required>
        <Input name="bank" defaultValue={r.bank ?? ""} maxLength={80} required />
      </Field>
      <Field label="IBAN" hint="AE and 21 digits" required>
        <Input name="iban" defaultValue={r.iban ? formatIban(r.iban) : ""} maxLength={40} required />
      </Field>
    </>
  );
}

/** Each document's new file, its date and the Emirates ID's number. All optional; a new file replaces the one kept. */
export function FileFields({
  files = [],
  kinds = FILE_KINDS,
}: {
  files?: StaffFileRow[];
  kinds?: readonly StaffFileKind[];
}) {
  return kinds.map((kind) => {
    const f = files.find((x) => x.kind === kind);
    return (
      <div
        key={kind}
        className="grid grid-cols-[repeat(auto-fill,minmax(15rem,1fr))] content-start gap-3 border-b border-border pb-4"
      >
        <DocumentUpload
          docKey={kind}
          label={kind === "spouse_emirates_id" ? `${FILE_LABEL[kind]}, if applicable` : FILE_LABEL[kind]}
        />
        {kind !== "spouse_emirates_id" && (
          <Field label={`${FILE_LABEL[kind]} expires`}>
            <DateField name={`expiresOn.${kind}`} defaultValue={f?.expiresOn ?? ""} />
          </Field>
        )}
        {kind === "emirates_id" && (
          <Field label="Emirates ID number">
            <Input name="emiratesId" defaultValue={f?.number ?? ""} placeholder="784-0000-0000000-0" maxLength={18} />
          </Field>
        )}
      </div>
    );
  });
}
