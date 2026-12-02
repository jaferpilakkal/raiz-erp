"use client";

import { createContext, useActionState, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { PhoneInput } from "@/components/Field";
import { Button } from "@/components/ui/button";
import type { SubmitState } from "@/lib/actions/applications";
import type { AdmissionOptions } from "@/lib/db/admission-options";
import { formatAdmissionType, formatGrade } from "@/lib/format";

const control = "w-full rounded-lg border bg-card px-3 py-2.5 text-base aria-invalid:border-destructive";

const Errors = createContext<Record<string, string>>({});
const SPAN = { 2: "sm:col-span-2", 3: "sm:col-span-3", 4: "sm:col-span-4", 6: "sm:col-span-6" };

/** One labelled control with its error. Module level on purpose: a component defined inside render would remount (and blur) its inputs on every keystroke. */
function F({
  name,
  label,
  span = 2,
  hint,
  htmlFor,
  children,
}: {
  name: string;
  label: string;
  span?: 2 | 3 | 4 | 6;
  hint?: string;
  /** The control's id, when the label wraps more than one (a phone's code picker and number). */
  htmlFor?: string;
  children: ReactNode;
}) {
  const error = useContext(Errors)[name];
  return (
    <label htmlFor={htmlFor} className={`flex flex-col gap-1 text-sm ${SPAN[span]}`}>
      <span className="font-medium">
        {label} {hint && <span className="font-normal text-muted-foreground">{hint}</span>}
      </span>
      {children}
      {error && <span className="text-destructive">{error}</span>}
    </label>
  );
}

/** A question answered with radio buttons: a fieldset, so tapping the question text never picks an answer. */
function G({ name, label, children }: { name: string; label: string; children: ReactNode }) {
  const error = useContext(Errors)[name];
  return (
    <fieldset className="flex min-w-0 flex-col gap-1 text-sm sm:col-span-3">
      <legend className="mb-1 font-medium">{label}</legend>
      {children}
      {error && <span className="text-destructive">{error}</span>}
    </fieldset>
  );
}

function Box({ title, children }: { title: string; children: ReactNode }) {
  return (
    <fieldset className="grid gap-4 rounded-xl border bg-card p-4 sm:grid-cols-6 sm:p-6">
      {/* floated, so the title sits inside the card as its first row rather than on its edge */}
      <legend className="float-left flex w-full items-center gap-2.5 text-lg font-semibold text-brand-deep sm:col-span-6">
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
  const summary = useRef<HTMLParagraphElement>(null);
  useEffect(() => summary.current?.focus(), [state?.nonce]);
  const bad = (name: string) => (err[name] ? true : undefined);

  const text = (name: string, props: Record<string, string | boolean> = {}) => (
    <input name={name} defaultValue={v[name] ?? ""} aria-invalid={bad(name)} className={control} {...props} />
  );
  const phone = (name: string, props: Record<string, string | boolean> = {}) => (
    <PhoneInput
      id={name}
      name={name}
      defaultValue={v[name] ?? ""}
      aria-invalid={bad(name)}
      className={control}
      {...props}
    />
  );
  const yesNo = (name: string, value: string, set: (s: string) => void) => (
    <div className="flex gap-8">
      {(["no", "yes"] as const).map((o) => (
        <label key={o} className="flex min-h-10 items-center gap-3 text-base">
          <input type="radio" name={name} value={o} checked={value === o} onChange={() => set(o)} className="size-5" />
          {o === "yes" ? "Yes" : "No"}
        </label>
      ))}
    </div>
  );

  return (
    <Errors.Provider value={err}>
      <form key={state?.nonce} action={run} className="grid gap-4">
        {state && (
          <p
            ref={summary}
            tabIndex={-1}
            role="alert"
            data-testid="form-error"
            className="rounded-lg border border-destructive/30 bg-status-closed-soft px-4 py-3 text-sm text-status-closed"
          >
            {state.message}
          </p>
        )}
        {/* honeypot: people never see or tab to it; bots fill every field */}
        <div aria-hidden="true" className="absolute -left-[9999px] h-0 w-0 overflow-hidden">
          <label>
            Website <input name="website" tabIndex={-1} autoComplete="off" />
          </label>
        </div>

        <Box title="Admission">
          <F name="institutionId" label="Institution">
            <select
              name="institutionId"
              required
              aria-invalid={bad("institutionId")}
              value={institutionId}
              onChange={(e) => setInstitution(e.target.value)}
              className={control}
            >
              <option value="">Choose…</option>
              {options.institutions.map((i) => (
                <option key={i.id} value={i.id}>
                  {i.name}
                </option>
              ))}
            </select>
          </F>
          <F name="programId" label="Program">
            <select
              name="programId"
              required
              aria-invalid={bad("programId")}
              value={activeProgram}
              onChange={(e) => setProgram(e.target.value)}
              className={control}
            >
              <option value="">Choose…</option>
              {programs.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </F>
          <F name="gradeId" label="Grade">
            <select
              name="gradeId"
              required
              aria-invalid={bad("gradeId")}
              defaultValue={v.gradeId ?? ""}
              key={activeProgram}
              className={control}
            >
              <option value="">Choose…</option>
              {grades.map((g) => (
                <option key={g.id} value={g.id}>
                  {formatGrade(g.name)}
                </option>
              ))}
            </select>
          </F>
          <G name="admissionType" label="Admission type">
            <div className="flex flex-col text-base">
              <label className="flex items-start gap-3 py-2">
                <input
                  type="radio"
                  name="admissionType"
                  value="new"
                  required
                  checked={type === "new"}
                  onChange={() => setType("new")}
                  className="mt-0.5 size-5"
                />
                {formatAdmissionType("new")}
              </label>
              <label className="flex items-start gap-3 py-2">
                <input
                  type="radio"
                  name="admissionType"
                  value="re_registration"
                  checked={type === "re_registration"}
                  onChange={() => setType("re_registration")}
                  className="mt-0.5 size-5"
                />
                {formatAdmissionType("re_registration")} (already studying at Raiz)
              </label>
            </div>
          </G>
          {type === "re_registration" && (
            <F name="claimedAdmissionNo" label="Existing admission number" hint="(if known)" span={3}>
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
            <F name="siblingClaimText" label="Elder sibling: name · grade · institution" span={3}>
              {text("siblingClaimText", { required: true })}
            </F>
          )}
          <p className="text-sm text-muted-foreground sm:col-span-6">
            Fees are calculated by the admission office and confirmed on approval.
          </p>
        </Box>

        <Box title="Student details">
          <F name="studentName" label="Name of the student" span={6}>
            {text("studentName", { required: true, autoComplete: "off" })}
          </F>
          <F name="dob" label="Date of birth">
            {text("dob", { type: "date", required: true })}
          </F>
          <F name="gender" label="Gender">
            <select
              name="gender"
              required
              aria-invalid={bad("gender")}
              defaultValue={v.gender ?? ""}
              className={control}
            >
              <option value="">Choose…</option>
              <option value="girl">Girl</option>
              <option value="boy">Boy</option>
            </select>
          </F>
          <F name="nationalityState" label="Nationality & state">
            {text("nationalityState", { required: true, placeholder: "Indian, Kerala" })}
          </F>
          <F name="emiratesId" label="Emirates ID number">
            {text("emiratesId", { placeholder: "784-YYYY-NNNNNNN-N", inputMode: "numeric" })}
          </F>
          <F name="emiratesIdValidTo" label="Valid to">
            {text("emiratesIdValidTo", { type: "date" })}
          </F>
          <F name="email" label="Email ID">
            {text("email", { type: "email", required: true, autoComplete: "email" })}
          </F>
          <F name="mobile" label="Mobile number" htmlFor="mobile">
            {phone("mobile", { required: true, autoComplete: "tel-national" })}
          </F>
          <div className="flex flex-col gap-1 text-sm sm:col-span-2">
            <label htmlFor="whatsapp" className="font-medium">
              WhatsApp number
            </label>
            {phone("whatsapp", err.whatsapp ? { "aria-describedby": "whatsapp-error" } : {})}
            <label className="flex items-center gap-2.5 py-1.5">
              <input type="checkbox" name="whatsappSame" defaultChecked={v.whatsappSame === "on"} className="size-5" />{" "}
              Same as mobile
            </label>
            {err.whatsapp && (
              <span id="whatsapp-error" className="text-destructive">
                {err.whatsapp}
              </span>
            )}
          </div>
          <F name="photo" label="Student photo" hint="(JPEG, PNG or WebP, up to 2 MB)" span={2}>
            <input
              name="photo"
              type="file"
              accept="image/jpeg,image/png,image/webp"
              aria-invalid={bad("photo")}
              className="text-base text-muted-foreground file:mr-3 file:min-h-10 file:cursor-pointer file:rounded-lg file:border file:border-input file:bg-card file:px-4 file:font-medium file:text-foreground hover:file:border-primary hover:file:text-primary"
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
            {text("previousSchool", { placeholder: "NIL if none" })}
          </F>
          <F name="completedClass" label="Completed class" span={3}>
            {text("completedClass", { placeholder: "NIL if none" })}
          </F>
          <F name="schoolCountry" label="Country of school" span={3}>
            {text("schoolCountry", { placeholder: "UAE / Other" })}
          </F>
          <F name="curriculum" label="Curriculum" span={3}>
            {text("curriculum", { placeholder: "CBSE / Other" })}
          </F>
          <F name="medicalInfo" label="Medical information (if any)" span={6}>
            <textarea
              name="medicalInfo"
              defaultValue={v.medicalInfo ?? ""}
              rows={3}
              placeholder="NIL if none"
              className={control}
            />
          </F>
        </Box>

        <Box title="Residence & transportation">
          <F name="areaId" label="Area" span={3}>
            <select
              name="areaId"
              required
              aria-invalid={bad("areaId")}
              defaultValue={v.areaId ?? ""}
              className={control}
            >
              <option value="">Choose…</option>
              {options.areas.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </select>
          </F>
          <F name="villaDetails" label="Villa details" span={3}>
            {text("villaDetails", { required: true })}
          </F>
          <G name="transportOptIn" label="Transportation required?">
            {yesNo("transportOptIn", transport, setTransport)}
          </G>
          {transport === "yes" && (
            <F name="pickupPoint" label="Drop / pickup point" hint="(defaults to the villa above)" span={3}>
              {text("pickupPoint")}
            </F>
          )}
          <p className="text-sm text-muted-foreground sm:col-span-6">
            Transport is optional. If chosen, its fee is added to the fee particulars and the admission officer
            finalises it. One price per area: no separate pickup-only or drop-only rate.
          </p>
        </Box>

        <div>
          <Button size="lg" pending={pending} className="w-full sm:w-auto">
            {pending ? "Submitting…" : submitLabel}
          </Button>
        </div>
      </form>
    </Errors.Provider>
  );
}
