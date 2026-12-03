"use client";

import { createContext, useActionState, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { PhoneInput } from "@/components/PhoneInput";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { DateField } from "@/components/ui/date-field";
import { Field } from "@/components/ui/field";
import { FileInput } from "@/components/ui/file-input";
import { Input, inputVariants, Textarea } from "@/components/ui/input";
import { Radio } from "@/components/ui/radio";
import { Select } from "@/components/ui/select";
import type { SubmitState } from "@/lib/actions/applications";
import type { AdmissionOptions } from "@/lib/db/admission-options";
import { formatAdmissionType, formatGrade } from "@/lib/format";
import { Alert } from "@/components/ui/alert";

// The comfortable density (the parent's page) is 44 px; inside the staff frame (data-density="dense") the same form
// takes the dense 36 px by itself, and the parent's explanations are not shown (`parentOnly`).
const tall = "min-h-11 in-data-[density=dense]:min-h-9";
const parentOnly = "in-data-[density=dense]:hidden";
const radioRow = "min-h-11 in-data-[density=dense]:min-h-6";

const Errors = createContext<Record<string, string>>({});
const SPAN = { 2: "sm:col-span-2", 3: "sm:col-span-3", 4: "sm:col-span-4", 6: "sm:col-span-6" };

/** One labelled control with its error. Module level on purpose: a component defined inside render would remount (and blur) its inputs on every keystroke. `required` draws the mark; the control carries `required` itself. */
function F({
  name,
  label,
  span = 2,
  htmlFor,
  required,
  children,
}: {
  name: string;
  label: string;
  span?: 2 | 3 | 4 | 6;
  /** The control's id, when the label wraps more than one (a phone's code picker and number). */
  htmlFor?: string;
  required?: boolean;
  children: ReactNode;
}) {
  const error = useContext(Errors)[name];
  return (
    <Field label={label} htmlFor={htmlFor} required={required} error={error} className={SPAN[span]}>
      {children}
    </Field>
  );
}

/** A question answered with radio buttons: a fieldset, so tapping the question text never picks an answer. */
function G({
  name,
  label,
  required,
  children,
}: {
  name: string;
  label: string;
  required?: boolean;
  children: ReactNode;
}) {
  const error = useContext(Errors)[name];
  return (
    <fieldset className="flex min-w-0 flex-col gap-1 text-sm sm:col-span-3">
      <legend className="mb-1 font-medium">
        {label}
        {required && (
          <span aria-hidden="true" className="ml-1 text-destructive">
            *
          </span>
        )}
      </legend>
      {children}
      {error && <span className="text-xs text-destructive">{error}</span>}
    </fieldset>
  );
}

function Box({ title, children }: { title: string; children: ReactNode }) {
  return (
    <fieldset className="grid gap-4 rounded-lg border bg-card p-4 sm:grid-cols-6 sm:p-6">
      {/* floated, so the title sits inside the card as its first row rather than on its edge */}
      <legend className="float-left flex w-full items-center gap-3 text-lg font-semibold text-brand-deep sm:col-span-6">
        <span aria-hidden="true" className="size-2.5 rounded-sm bg-brand-green" />
        {title}
      </legend>
      {children}
    </fieldset>
  );
}

/** Screen 3. Server-rendered on first paint; the action validates everything again. Same component serves manual entry. */
export function AdmissionForm({
  action,
  options,
  submitLabel = "Submit admission form",
}: {
  action: (prev: SubmitState, form: FormData) => Promise<SubmitState>;
  options: AdmissionOptions;
  submitLabel?: string;
}) {
  const [state, run, pending] = useActionState(action, undefined);
  const v = state?.values ?? {};
  const err = state?.fields ?? {};

  const [institutionId, setInstitution] = useState(
    v.institutionId ?? (options.institutions.length === 1 ? options.institutions[0].id : ""),
  );
  const programs = options.programs.filter((p) => p.institutionIds.includes(institutionId));
  const [programId, setProgram] = useState(v.programId ?? "");
  const activeProgram = programs.some((p) => p.id === programId)
    ? programId
    : programs.length === 1
      ? programs[0].id
      : "";
  const grades = options.grades.filter((g) => g.programId === activeProgram);

  const [type, setType] = useState(v.admissionType ?? "");
  const [sibling, setSibling] = useState(v.siblingClaimed ?? "no");
  const [transport, setTransport] = useState(v.transportOptIn ?? "no");

  // After a refused submit the page is still scrolled to the button; move focus (and the view) to the message.
  const summary = useRef<HTMLDivElement>(null);
  useEffect(() => summary.current?.focus(), [state?.nonce]);
  const bad = (name: string) => (err[name] ? true : undefined);

  const text = (name: string, props: Record<string, string | boolean> = {}) => (
    <Input name={name} defaultValue={v[name] ?? ""} aria-invalid={bad(name)} className={tall} {...props} />
  );
  const date = (name: string, props: Record<string, string | boolean> = {}) => (
    <DateField name={name} defaultValue={v[name] ?? ""} aria-invalid={bad(name)} className={tall} {...props} />
  );
  const phone = (name: string, props: Record<string, string | boolean> = {}) => (
    <PhoneInput
      id={name}
      name={name}
      defaultValue={v[name] ?? ""}
      aria-invalid={bad(name)}
      className={inputVariants({ className: tall })}
      {...props}
    />
  );
  const yesNo = (name: string, value: string, set: (s: string) => void) => (
    <div className="flex gap-8">
      {(["no", "yes"] as const).map((o) => (
        <Radio
          key={o}
          name={name}
          value={o}
          label={o === "yes" ? "Yes" : "No"}
          checked={value === o}
          onChange={() => set(o)}
          className={radioRow}
        />
      ))}
    </div>
  );

  return (
    <Errors.Provider value={err}>
      <form key={state?.nonce} action={run} className="grid gap-4">
        {state && (
          <Alert ref={summary} tone="danger" refusal testId="form-error">
            {state.message}
          </Alert>
        )}
        {/* honeypot: people never see or tab to it; bots fill every field */}
        <div aria-hidden="true" className="absolute -left-[9999px] h-0 w-0 overflow-hidden">
          <label>
            Website <input name="website" tabIndex={-1} autoComplete="off" />
          </label>
        </div>

        <Box title="Admission">
          <F name="institutionId" label="Institution" required>
            <Select
              name="institutionId"
              required
              aria-invalid={bad("institutionId")}
              value={institutionId}
              onChange={(e) => setInstitution(e.target.value)}
              className={tall}
            >
              <option value="">Choose…</option>
              {options.institutions.map((i) => (
                <option key={i.id} value={i.id}>
                  {i.name}
                </option>
              ))}
            </Select>
          </F>
          <F name="programId" label="Program" required>
            <Select
              name="programId"
              required
              aria-invalid={bad("programId")}
              value={activeProgram}
              onChange={(e) => setProgram(e.target.value)}
              className={tall}
            >
              <option value="">Choose…</option>
              {programs.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </Select>
          </F>
          <F name="gradeId" label="Grade" required>
            <Select
              name="gradeId"
              required
              aria-invalid={bad("gradeId")}
              defaultValue={v.gradeId ?? ""}
              key={activeProgram}
              className={tall}
            >
              <option value="">Choose…</option>
              {grades.map((g) => (
                <option key={g.id} value={g.id}>
                  {formatGrade(g.name)}
                </option>
              ))}
            </Select>
          </F>
          <G name="admissionType" label="Admission type" required>
            <div className="flex flex-col">
              <Radio
                name="admissionType"
                value="new"
                required
                label={formatAdmissionType("new")}
                checked={type === "new"}
                onChange={() => setType("new")}
                className={radioRow}
              />
              <Radio
                name="admissionType"
                value="re_registration"
                label={
                  <span>
                    {formatAdmissionType("re_registration")}
                    <span className={`block text-xs text-muted-foreground ${parentOnly}`}>
                      Already studying at Raiz
                    </span>
                  </span>
                }
                checked={type === "re_registration"}
                onChange={() => setType("re_registration")}
                className={radioRow}
              />
            </div>
          </G>
          {type === "re_registration" && (
            <F name="claimedAdmissionNo" label="Existing admission number" span={3}>
              {text("claimedAdmissionNo")}
            </F>
          )}
          <G
            name="siblingClaimed"
            label="Does the student have an elder brother or sister currently studying at any Raiz institution?"
          >
            {yesNo("siblingClaimed", sibling, setSibling)}
          </G>
          {sibling === "yes" && (
            <F name="siblingClaimText" label="Elder sibling" span={3} required>
              {text("siblingClaimText", { required: true, placeholder: "Name, grade, institution" })}
            </F>
          )}
          <p className={`text-sm text-muted-foreground sm:col-span-6 ${parentOnly}`}>
            Fees are calculated by the admission office and confirmed on approval.
          </p>
        </Box>

        <Box title="Student details">
          <F name="studentName" label="Name of the student" span={6} required>
            {text("studentName", { required: true, autoComplete: "off" })}
          </F>
          <F name="dob" label="Date of birth" required>
            {date("dob", { required: true })}
          </F>
          <F name="gender" label="Gender" required>
            <Select name="gender" required aria-invalid={bad("gender")} defaultValue={v.gender ?? ""} className={tall}>
              <option value="">Choose…</option>
              <option value="girl">Girl</option>
              <option value="boy">Boy</option>
            </Select>
          </F>
          <F name="nationalityState" label="Nationality & state" required>
            {text("nationalityState", { required: true, placeholder: "Indian, Kerala" })}
          </F>
          <F name="emiratesId" label="Emirates ID number">
            {text("emiratesId", { placeholder: "784-2019-1234567-1", inputMode: "numeric" })}
          </F>
          <F name="emiratesIdValidTo" label="Valid to">
            {date("emiratesIdValidTo")}
          </F>
          <F name="email" label="Email ID" required>
            {text("email", { type: "email", required: true, autoComplete: "email" })}
          </F>
          <F name="mobile" label="Mobile number" htmlFor="mobile" required>
            {phone("mobile", { required: true, autoComplete: "tel-national" })}
          </F>
          <div className="grid gap-1 sm:col-span-2">
            <Field label="WhatsApp number" htmlFor="whatsapp" error={err.whatsapp}>
              {phone("whatsapp")}
            </Field>
            <Checkbox
              name="whatsappSame"
              defaultChecked={v.whatsappSame === "on"}
              label="Same as mobile"
              className={radioRow}
            />
          </div>
          <F name="photo" label="Student photo" span={2}>
            <FileInput
              name="photo"
              accept="image/jpeg,image/png,image/webp"
              aria-invalid={bad("photo")}
              className="text-base file:min-h-11 in-data-[density=dense]:text-sm in-data-[density=dense]:file:min-h-9"
            />
          </F>
        </Box>

        {(["father", "mother"] as const).map((who) => (
          <Box key={who} title={who === "father" ? "Father" : "Mother"}>
            <F name={`${who}Name`} label={`Name of the ${who}`} span={3}>
              {text(`${who}Name`)}
            </F>
            <F name={`${who}Profession`} label="Profession" span={3}>
              {text(`${who}Profession`)}
            </F>
            <F name={`${who}Mobile`} label="Mobile" span={3} htmlFor={`${who}Mobile`}>
              {phone(`${who}Mobile`)}
            </F>
            <F name={`${who}Whatsapp`} label="WhatsApp" span={3} htmlFor={`${who}Whatsapp`}>
              {phone(`${who}Whatsapp`)}
            </F>
            <F name={`${who}Email`} label="Email ID" span={6}>
              {text(`${who}Email`, { type: "email" })}
            </F>
          </Box>
        ))}

        <Box title="Previous academic information">
          <F name="previousSchool" label="Previous school" span={3}>
            {text("previousSchool")}
          </F>
          <F name="completedClass" label="Completed class" span={3}>
            {text("completedClass")}
          </F>
          <F name="schoolCountry" label="Country of school" span={3}>
            {text("schoolCountry", { placeholder: "UAE / Other" })}
          </F>
          <F name="curriculum" label="Curriculum" span={3}>
            {text("curriculum", { placeholder: "CBSE / Other" })}
          </F>
          <F name="medicalInfo" label="Medical information" span={6}>
            <Textarea name="medicalInfo" defaultValue={v.medicalInfo ?? ""} rows={3} />
          </F>
        </Box>

        <Box title="Residence & transportation">
          <F name="areaId" label="Area" span={3} required>
            <Select name="areaId" required aria-invalid={bad("areaId")} defaultValue={v.areaId ?? ""} className={tall}>
              <option value="">Choose…</option>
              {options.areas.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </Select>
          </F>
          <F name="villaDetails" label="Villa details" span={3} required>
            {text("villaDetails", { required: true })}
          </F>
          <G name="transportOptIn" label="Transportation required?">
            {yesNo("transportOptIn", transport, setTransport)}
          </G>
          {transport === "yes" && (
            <F name="pickupPoint" label="Drop / pickup point" span={3}>
              {text("pickupPoint", { placeholder: "Same as the villa address" })}
            </F>
          )}
          {transport === "yes" && (
            <p className={`text-sm text-muted-foreground sm:col-span-6 ${parentOnly}`}>
              One price per area, added to the fees.
            </p>
          )}
        </Box>

        <div>
          <Button
            size="lg"
            pending={pending}
            className="w-full in-data-[density=dense]:min-h-9 in-data-[density=dense]:text-sm sm:w-auto"
          >
            {pending ? "Submitting…" : submitLabel}
          </Button>
        </div>
      </form>
    </Errors.Provider>
  );
}
