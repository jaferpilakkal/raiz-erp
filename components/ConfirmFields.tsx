import type { ReactNode } from "react";
import { formatAdmissionType, formatGrade } from "@/lib/format";
import { Field, inputClass } from "./Field";

export type GradeChoice = { id: string; programName: string; gradeName: string };

/**
 * The "Officer confirms" inputs (screen 5): used by Continue and, once confirmed, behind the lock switch; after
 * approval without the admission number (correctAction).
 */
export function ConfirmFields(p: {
  version: number;
  grades: GradeChoice[];
  gradeId: string;
  admissionType: "new" | "re_registration";
  admissionNo: string;
  admissionDate: string;
  suggestion: string | null;
  /** Approved: the number is shown, not an input (ADR-023). */
  numberFixed?: boolean;
  /** Whose number this is, for a re-registration (rendered by the page). */
  numberNote?: ReactNode;
  errors?: Record<string, string>;
}) {
  const bad = (n: string) => (p.errors?.[n] ? true : undefined);
  return (
    <>
      <input type="hidden" name="version" value={p.version} />
      <Field label="Program · grade">
        <select name="gradeId" defaultValue={p.gradeId} aria-invalid={bad("gradeId")} className={inputClass}>
          {p.grades.map((g) => (
            <option key={g.id} value={g.id}>
              {g.programName} · {formatGrade(g.gradeName)}
            </option>
          ))}
        </select>
      </Field>
      <fieldset className="flex flex-col gap-1 text-sm" aria-invalid={bad("admissionType")}>
        <legend className="mb-1 font-medium">Admission type</legend>
        <div className="flex flex-wrap gap-x-6">
          <label className="flex min-h-10 items-center gap-2.5">
            <input type="radio" name="admissionType" value="new" defaultChecked={p.admissionType === "new"} />
            {formatAdmissionType("new")}
          </label>
          <label className="flex min-h-10 items-center gap-2.5">
            <input
              type="radio"
              name="admissionType"
              value="re_registration"
              defaultChecked={p.admissionType === "re_registration"}
            />
            {formatAdmissionType("re_registration")}
          </label>
        </div>
        <span className="text-xs text-muted-foreground">
          From the form. Re-registration waives the registration fee and uses the re-registration tuition rate.
        </span>
      </fieldset>
      {p.numberFixed ? (
        // after approval the number is the student's for life (ADR-023): shown, never sent
        <div className="flex flex-col gap-1.5 text-sm">
          <span className="font-medium">Admission number</span>
          <span>
            {p.admissionNo} <span className="text-xs text-muted-foreground">(for life: it stays as approved)</span>
          </span>
        </div>
      ) : (
        <>
          <Field label="Admission number">
            <input
              name="admissionNo"
              defaultValue={p.admissionNo}
              autoCapitalize="characters"
              autoComplete="off"
              spellCheck={false}
              aria-invalid={bad("admissionNo")}
              className={inputClass}
            />
          </Field>
          {p.numberNote && <p className="-mt-2">{p.numberNote}</p>}
          <p className="-mt-2 text-xs text-muted-foreground">
            Re-registration keeps the existing number. For a new admission,{" "}
            {p.suggestion ? (
              <>
                next free: <b>{p.suggestion}</b>.
              </>
            ) : (
              "this institution's number format has no numbers left: set a longer one in Masters, or type a number."
            )}
          </p>
        </>
      )}
      <Field label="Admission date">
        <input
          type="date"
          name="admissionDate"
          defaultValue={p.admissionDate}
          aria-invalid={bad("admissionDate")}
          className={inputClass}
        />
      </Field>
    </>
  );
}
