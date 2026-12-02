import type { ReactNode } from "react";
import { Radio } from "@/components/ui/radio";
import { DateField } from "@/components/ui/date-field";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { formatAdmissionType, formatGrade } from "@/lib/format";
import { Field } from "@/components/ui/field";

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
        <Select name="gradeId" defaultValue={p.gradeId} aria-invalid={bad("gradeId")}>
          {p.grades.map((g) => (
            <option key={g.id} value={g.id}>
              {g.programName} · {formatGrade(g.gradeName)}
            </option>
          ))}
        </Select>
      </Field>
      <fieldset className="flex flex-col gap-1 text-sm" aria-invalid={bad("admissionType")}>
        <legend className="mb-1 font-medium">Admission type</legend>
        <div className="flex flex-wrap gap-x-6">
          <Radio
            label={formatAdmissionType("new")}
            name="admissionType"
            value="new"
            defaultChecked={p.admissionType === "new"}
          />
          <Radio
            label={formatAdmissionType("re_registration")}
            name="admissionType"
            value="re_registration"
            defaultChecked={p.admissionType === "re_registration"}
          />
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
            <Input
              name="admissionNo"
              defaultValue={p.admissionNo}
              autoCapitalize="characters"
              autoComplete="off"
              spellCheck={false}
              aria-invalid={bad("admissionNo")}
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
        <DateField name="admissionDate" defaultValue={p.admissionDate} aria-invalid={bad("admissionDate")} />
      </Field>
    </>
  );
}
