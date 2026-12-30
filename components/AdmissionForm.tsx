"use client";

import { createContext, useActionState, useContext, useEffect, useId, useRef, useState, type ReactNode } from "react";
import { DocumentUpload } from "@/components/DocumentUpload";
import { PhoneInput } from "@/components/PhoneInput";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { DateField } from "@/components/ui/date-field";
import { DescriptionList } from "@/components/ui/description-list";
import { Field } from "@/components/ui/field";
import { FileInput } from "@/components/ui/file-input";
import { Input, inputVariants, Textarea } from "@/components/ui/input";
import { Radio } from "@/components/ui/radio";
import { Section, SECTION_TITLE, SectionLine } from "@/components/ui/section";
import { Select } from "@/components/ui/select";
import type { SubmitState } from "@/lib/actions/applications";
import type { AdmissionOptions } from "@/lib/db/admission-options";
import { formatAdmissionType, formatDate, formatGrade, formatPhone, formatYear } from "@/lib/format";
import { shrinkChosen } from "@/lib/uploads/shrink";
import { phoneDigits } from "@/lib/validators/application";
import { DOCUMENTS } from "@/lib/validators/documents";
import { Alert } from "@/components/ui/alert";

// The comfortable density (the parent's page) is 44 px; inside the staff frame (data-density="dense") the same form
// takes the dense 36 px by itself, and the parent's explanations are not shown (`parentOnly`).
const tall = "min-h-11 md:in-data-[density=dense]:min-h-9";
const parentOnly = "in-data-[density=dense]:hidden";
const radioRow = "min-h-11 md:in-data-[density=dense]:min-h-6";
const sendButton = "w-full md:in-data-[density=dense]:min-h-9 md:in-data-[density=dense]:text-sm sm:w-auto";
const fileBox = "text-base file:min-h-11 md:in-data-[density=dense]:text-sm md:in-data-[density=dense]:file:min-h-9";

const Errors = createContext<Record<string, string>>({});
/** Drawn for a parent (yellow labels that stay in view) and not for the staff's Manual entry (a staff page's titles). */
const ForParent = createContext(false);
const SPAN = { 2: "sm:col-span-2", 3: "sm:col-span-3", 4: "sm:col-span-4", 6: "sm:col-span-6" };

/** One labelled control with its error. Module level on purpose: a component defined inside render would remount (and blur) its inputs on every keystroke. `required` draws the mark; the control carries `required` itself. */
function F({
  name,
  label,
  span = 2,
  htmlFor,
  required,
  hint,
  children,
}: {
  name: string;
  label: string;
  span?: 2 | 3 | 4 | 6;
  /** The control's id, when the label wraps more than one (a phone's code picker and number). */
  htmlFor?: string;
  required?: boolean;
  /** Told to a parent only: staff know it. */
  hint?: ReactNode;
  children: ReactNode;
}) {
  const error = useContext(Errors)[name];
  const parent = useContext(ForParent);
  return (
    <Field
      label={label}
      htmlFor={htmlFor}
      required={required}
      hint={parent ? hint : undefined}
      error={error}
      className={SPAN[span]}
    >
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
      <legend className="mb-1 font-semibold">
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

const BOXES = [
  "Admission",
  "Student details",
  "Documents",
  "Father",
  "Mother",
  "Previous academic information",
  "Residence & transportation",
] as const;
type BoxTitle = (typeof BOXES)[number];

// A parent's section: its yellow label in a column of its own on a computer, above the questions on a phone.
const PART = "min-w-0 border-b pb-8 lg:grid lg:grid-cols-[14.5rem_minmax(0,1fr)] lg:gap-10 lg:py-10";
// the same two columns without a grid: Safari leaves a fieldset's legend out of one
const PART_BOX = "min-w-0 border-b pb-8 lg:py-10";

/** The brand book's yellow label; a title of two lines gets a label on each. */
const PartLabel = ({ children }: { children: string }) => (
  <span className="block leading-9">
    <span className="rounded-lg bg-brand-yellow box-decoration-clone px-3 py-1 text-base font-semibold text-brand-deep lg:text-lg">
      {children}
    </span>
  </span>
);

/**
 * A section of the form; `data-box` is what the review page reads its answers from. The legend is floated, so it is laid
 * out like any other box and not on the fieldset's edge; a parent's stays in view while its questions scroll by.
 */
function Box({ title, children }: { title: BoxTitle; children: ReactNode }) {
  const parent = useContext(ForParent);
  return (
    <fieldset
      id={useId()}
      data-box={title}
      // on a phone the office's form is a surface for each section; a parent's page is white already
      data-surface={parent ? undefined : ""}
      className={parent ? PART_BOX : "min-w-0"}
    >
      {parent ? (
        <legend className="sticky top-(--bar) z-10 float-left -mx-4 mb-2 flex w-[calc(100%+2rem)] items-center justify-between gap-3 bg-card px-4 pt-6 pb-2 sm:-mx-6 sm:w-[calc(100%+3rem)] sm:px-6 lg:top-6 lg:mx-0 lg:mb-0 lg:w-[14.5rem] lg:flex-col lg:items-start lg:gap-2 lg:p-0">
          <PartLabel>{title}</PartLabel>
          <span className="shrink-0 text-sm text-muted-foreground lg:pl-3">
            {BOXES.indexOf(title) + 1} of {BOXES.length}
          </span>
        </legend>
      ) : (
        <legend className={`float-left mb-3 flex w-full items-center gap-3 ${SECTION_TITLE}`}>
          {title}
          <SectionLine />
        </legend>
      )}
      <div
        className={`clear-both grid gap-x-4 gap-y-5 max-lg:[&_:is(input,select,textarea)]:scroll-mt-24 sm:grid-cols-6 ${parent ? "lg:ml-[17rem] lg:clear-none" : ""}`}
      >
        {children}
      </div>
    </fieldset>
  );
}

/**
 * A mobile and its WhatsApp. "Same as mobile" (owner, 7 Dec 2026): ticked, the WhatsApp box shows the mobile as it
 * is typed and cannot be typed in; the server stores the mobile whatever the box sends (lib/validators/application.ts).
 */
function Phones({
  who,
  values: v,
  mobileLabel,
  whatsappLabel,
  span,
  required,
}: {
  who?: "father" | "mother";
  values: Record<string, string>;
  mobileLabel: string;
  whatsappLabel: string;
  span: 2 | 3;
  required?: boolean;
}) {
  const err = useContext(Errors);
  const mobile = who ? `${who}Mobile` : "mobile";
  const whatsapp = who ? `${who}Whatsapp` : "whatsapp";
  const [typed, setTyped] = useState({ mobile: v[mobile] ?? "", whatsapp: v[whatsapp] ?? "" });
  const [same, setSame] = useState(v[`${whatsapp}Same`] === "on");
  const box = (name: "mobile" | "whatsapp", props: Record<string, string | boolean> = {}) => (
    <PhoneInput
      id={name === "mobile" ? mobile : whatsapp}
      name={name === "mobile" ? mobile : whatsapp}
      value={name === "whatsapp" && same ? typed.mobile : typed[name]}
      onChange={(e) => setTyped({ ...typed, [name]: e.target.value })}
      aria-invalid={err[name === "mobile" ? mobile : whatsapp] ? true : undefined}
      className={inputVariants({ className: tall })}
      {...props}
    />
  );
  return (
    <>
      <F name={mobile} label={mobileLabel} span={span} htmlFor={mobile} required={required}>
        {box("mobile", required ? { required: true, autoComplete: "tel-national" } : {})}
      </F>
      <Field
        label={whatsappLabel}
        htmlFor={whatsapp}
        error={same ? undefined : err[whatsapp]}
        className={SPAN[span]}
        aside={
          // a 44 px target for a thumb, reaching up into the space above so it never lies over the box below
          <Checkbox
            name={`${whatsapp}Same`}
            checked={same}
            onChange={(e) => setSame(e.target.checked)}
            label="Same as mobile"
            className={`-mt-5 -mb-1 flex items-end pb-1 ${radioRow}`}
          />
        }
      >
        {box("whatsapp", same ? { readOnly: true, className: inputVariants({ className: `${tall} bg-muted` }) } : {})}
      </Field>
    </>
  );
}

type Answers = { id: string; title: BoxTitle; answers: { label: string; value: string }[] };

/**
 * What a control shows a person: an option's text, a file's name, a date as people read it, a phone with its code, a
 * document's chosen files (its `data-shown`).
 */
function shown(c: HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement | null): string {
  if (!c) return "";
  if (c.dataset.shown !== undefined) return c.dataset.shown;
  if (c instanceof HTMLSelectElement) return c.value ? (c.selectedOptions[0]?.text ?? "") : "";
  if (c instanceof HTMLInputElement && c.type === "file") return c.files?.[0]?.name ?? "";
  const value = c.value.trim();
  if (!value) return "";
  if (c.type === "date") return formatDate(value);
  if (c.type === "tel") return formatPhone(`+971${phoneDigits(value)}`);
  return value;
}

/** Every question of every section as the person answered it, read from the form itself (owner, 7 Dec 2026). */
function sectionsOf(form: HTMLFormElement): Answers[] {
  return [...form.querySelectorAll<HTMLFieldSetElement>("fieldset[data-box]")].map((box) => ({
    id: box.id,
    title: box.dataset.box as BoxTitle,
    answers: [...box.querySelectorAll<HTMLElement>('[data-slot="field"], fieldset')].map((q) => {
      if (q instanceof HTMLFieldSetElement) {
        // a question answered with radios: the legend's own text, and the chosen answer's first line
        const chosen = q.querySelector<HTMLInputElement>("input[type=radio]:checked");
        return {
          label: q.querySelector("legend")?.firstChild?.textContent ?? "",
          value: chosen?.closest("label")?.querySelector("span")?.firstChild?.textContent ?? "",
        };
      }
      return {
        label: q.querySelector("label > span")?.textContent ?? "",
        value: shown(q.querySelector("input[name], select[name], textarea[name]")),
      };
    }),
  }));
}

/** "Raiz Global: Pre-KG to KG 2." for each institution, from the grades the form offers. */
const gradesOf = (o: AdmissionOptions) =>
  o.institutions.map((i) => {
    const run = o.programs.filter((p) => p.institutionId === i.id).map((p) => p.id);
    const grades = o.grades.filter((g) => run.includes(g.programId)).map((g) => formatGrade(g.name));
    if (!grades.length) return null;
    return (
      <span key={i.id} className="block">
        {i.name}: {grades.length > 1 ? `${grades[0]} to ${grades.at(-1)}` : grades[0]}.
      </span>
    );
  });

const focusOnMount = (el: HTMLElement | null) => el?.focus();

/** Screen 3. Server-rendered on first paint; the action validates everything again. Same component serves manual entry. */
export function AdmissionForm({
  action,
  options,
  submitLabel = "Confirm and submit",
  parent = false,
  initial,
}: {
  action: (prev: SubmitState, form: FormData) => Promise<SubmitState>;
  options: AdmissionOptions;
  submitLabel?: string;
  /** The parent's own page (`ParentForm`), not the staff's Manual entry. */
  parent?: boolean;
  /** Answers to begin with: the ones a parent's device kept. */
  initial?: Record<string, string>;
}) {
  const [state, run, pending] = useActionState(action, undefined);
  const v = state?.values ?? initial ?? {};
  const err = state?.fields ?? {};

  const [institutionId, setInstitution] = useState(
    v.institutionId ?? (options.institutions.length === 1 ? options.institutions[0].id : ""),
  );
  // the years open at the chosen institution; before one is chosen, those open at every institution
  const places = institutionId ? options.institutions.filter((i) => i.id === institutionId) : options.institutions;
  const years = (places[0]?.years ?? []).filter((y) => places.every((i) => i.years.includes(y)));
  const [year, setYear] = useState(v.year ?? "");
  const activeYear = years.includes(year) ? year : years.length === 1 ? years[0] : "";
  const programs = options.programs.filter((p) => p.institutionId === institutionId);
  const [programId, setProgram] = useState(v.programId ?? "");
  const activeProgram = programs.some((p) => p.id === programId)
    ? programId
    : programs.length === 1
      ? programs[0].id
      : "";
  const grades = options.grades.filter((g) => g.programId === activeProgram);
  const areas = options.areas.filter((a) => a.institutionId === institutionId);

  const [type, setType] = useState(v.admissionType ?? "");
  const [sibling, setSibling] = useState(v.siblingClaimed ?? "no");
  const [transport, setTransport] = useState(v.transportOptIn ?? "no");

  // The review page (owner, 7 Dec 2026): the form stays in the page, hidden, so Change loses nothing and Confirm sends
  // it. A refusal comes back with a new nonce, which ends the review and shows the form with its message.
  const form = useRef<HTMLFormElement>(null);
  const [review, setReview] = useState<{ nonce?: number; sections: Answers[] }>();
  const reviewing = review && review.nonce === state?.nonce ? review.sections : null;
  const startReview = () => {
    if (form.current?.reportValidity()) setReview({ nonce: state?.nonce, sections: sectionsOf(form.current) });
  };
  const change = (id: string) => {
    setReview(undefined);
    requestAnimationFrame(() => {
      const box = document.getElementById(id);
      box?.scrollIntoView({ block: "start" });
      box?.querySelector<HTMLElement>("input:not([readonly]), select, textarea")?.focus({ preventScroll: true });
    });
  };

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
    <ForParent.Provider value={parent}>
      <Errors.Provider value={err}>
        <form ref={form} key={state?.nonce} action={run}>
          {state && !reviewing && (
            <Alert ref={summary} tone="danger" refusal testId="form-error" className="my-6">
              {state.message}
            </Alert>
          )}
          {/* honeypot: people never see or tab to it; bots fill every field */}
          <div aria-hidden="true" className="absolute -left-[9999px] h-0 w-0 overflow-hidden">
            <label>
              Website <input name="website" tabIndex={-1} autoComplete="off" />
            </label>
          </div>

          <div className={reviewing ? "hidden" : parent ? "" : "grid gap-8"}>
            <Box title="Admission">
              {years.length > 1 ? (
                <F name="year" label="School year" span={6} required>
                  <Select
                    name="year"
                    required
                    aria-invalid={bad("year")}
                    value={activeYear}
                    onChange={(e) => setYear(e.target.value)}
                    className={tall}
                  >
                    <option value="">Choose…</option>
                    {years.map((y) => (
                      <option key={y} value={y}>
                        {formatYear(y)}
                      </option>
                    ))}
                  </Select>
                </F>
              ) : (
                <input type="hidden" name="year" value={activeYear} />
              )}
              <F name="institutionId" label="Institution" required hint={gradesOf(options)}>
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
                        {formatAdmissionType("re_registration")}{" "}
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
                <Select
                  name="gender"
                  required
                  aria-invalid={bad("gender")}
                  defaultValue={v.gender ?? ""}
                  className={tall}
                >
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
              <F name="email" label="Email ID" required hint="The admission letter and receipts go to this address.">
                {text("email", { type: "email", required: true, autoComplete: "email" })}
              </F>
              <Phones values={v} mobileLabel="Mobile number" whatsappLabel="WhatsApp number" span={3} required />
              <F name="photo" label="Student photo" span={6}>
                <FileInput
                  name="photo"
                  accept="image/jpeg,image/png,image/webp"
                  aria-invalid={bad("photo")}
                  onChange={(e) => shrinkChosen(e.currentTarget, 1600)}
                  className={fileBox}
                />
              </F>
            </Box>

            <Box title="Documents">
              {DOCUMENTS.map((d) => (
                <DocumentUpload
                  key={d.key}
                  docKey={d.key}
                  label={d.key === "sponsorEmiratesId" ? `${d.label} (optional)` : d.label}
                  tokens={v[`doc.${d.key}`]}
                  error={err[`doc.${d.key}`]}
                  className={SPAN[3]}
                  fileClassName={fileBox}
                />
              ))}
            </Box>

            {(["father", "mother"] as const).map((who) => (
              <Box key={who} title={who === "father" ? "Father" : "Mother"}>
                <F name={`${who}Name`} label={`Name of the ${who}`} span={3}>
                  {text(`${who}Name`)}
                </F>
                <F name={`${who}Profession`} label="Profession" span={3}>
                  {text(`${who}Profession`)}
                </F>
                <Phones who={who} values={v} mobileLabel="Mobile" whatsappLabel="WhatsApp" span={3} />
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
                <Select
                  name="areaId"
                  required
                  aria-invalid={bad("areaId")}
                  defaultValue={v.areaId ?? ""}
                  key={institutionId}
                  className={tall}
                >
                  <option value="">Choose…</option>
                  {areas.map((a) => (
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

            <div className={parent ? "grid justify-items-start gap-3 pt-8 lg:pl-[17rem]" : ""}>
              <Button type="button" size="lg" onClick={startReview} className={sendButton}>
                Review
              </Button>
              {parent && (
                <p className="text-sm text-muted-foreground">
                  Your answers stay on this phone or computer until you send the form.
                </p>
              )}
            </div>
          </div>

          {reviewing && (
            <>
              <div data-review className={`grid gap-1 ${parent ? "border-b py-8" : "mb-6"}`}>
                <h2 ref={focusOnMount} tabIndex={-1} className="text-xl font-semibold outline-none">
                  Check the form
                </h2>
                <p className="text-sm text-muted-foreground">Nothing is sent until you confirm.</p>
              </div>
              <div className={parent ? "" : "grid gap-8"}>
                {reviewing.map((s) => {
                  const back = (
                    <Button type="button" variant="secondary" onClick={() => change(s.id)}>
                      Change
                    </Button>
                  );
                  const answers = <DescriptionList items={s.answers} columns={2} />;
                  return parent ? (
                    <section key={s.id} aria-label={s.title} className={PART}>
                      <div className="flex items-center justify-between gap-3 pt-6 pb-4 lg:flex-col lg:items-start lg:justify-start lg:p-0">
                        <h3>
                          <PartLabel>{s.title}</PartLabel>
                        </h3>
                        {back}
                      </div>
                      {answers}
                    </section>
                  ) : (
                    <Section key={s.id} title={s.title} actions={back}>
                      {answers}
                    </Section>
                  );
                })}
              </div>
              <div className={parent ? "pt-8 lg:pl-[17rem]" : "pt-8"}>
                <Button size="lg" pending={pending} className={sendButton}>
                  {pending ? "Submitting…" : submitLabel}
                </Button>
              </div>
            </>
          )}
        </form>
      </Errors.Provider>
    </ForParent.Provider>
  );
}
