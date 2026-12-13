"use client";

import { Lock } from "lucide-react";
import { useRef, useState, type ReactNode } from "react";
import { Hint } from "@/components/ui/help";
import { Tooltip } from "@/components/ui/tooltip";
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
  // the number hint follows the type picked: a new admission is offered the next free number, a re-registration keeps its own
  const [type, setType] = useState(p.admissionType);
  const no = useRef<HTMLInputElement>(null);
  return (
    <>
      <input type="hidden" name="version" value={p.version} />
      <Field label="Program and grade">
        <Select name="gradeId" defaultValue={p.gradeId} aria-invalid={bad("gradeId")}>
          {p.grades.map((g) => (
            <option key={g.id} value={g.id}>
              {g.programName}, {formatGrade(g.gradeName)}
            </option>
          ))}
        </Select>
      </Field>
      <fieldset
        className="flex flex-col gap-1 text-sm"
        aria-invalid={bad("admissionType")}
        onChange={(e) => {
          const t = e.target as unknown as HTMLInputElement;
          if (t.name === "admissionType") setType(t.value as "new" | "re_registration");
        }}
      >
        <legend className="mb-1 flex items-center gap-2 font-semibold">
          Admission type
          <Hint label="Admission type">
            From the form. Re-registration waives the registration fee and uses the re-registration tuition rate.
          </Hint>
        </legend>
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
      </fieldset>
      {p.numberFixed ? (
        // after approval the number is the student's for life (ADR-023): shown, never sent
        <div className="flex flex-col gap-2 text-sm">
          <span className="font-semibold">Admission number</span>
          <span className="inline-flex items-center gap-2">
            {p.admissionNo}
            <Tooltip content="For life: it stays as approved.">
              <button
                type="button"
                aria-label="Admission number is for life"
                className="inline-grid text-muted-foreground"
              >
                <Lock aria-hidden="true" className="size-3.5" />
              </button>
            </Tooltip>
          </span>
        </div>
      ) : (
        // one grid cell: the notes stay under the number box in a two-column grid
        <div className="flex flex-col gap-2">
          <Field label="Admission number">
            <Input
              name="admissionNo"
              ref={no}
              defaultValue={p.admissionNo}
              placeholder={type === "new" && p.suggestion ? `Next free: ${p.suggestion}` : undefined}
              autoCapitalize="characters"
              autoComplete="off"
              spellCheck={false}
              aria-invalid={bad("admissionNo")}
            />
          </Field>
          {p.numberNote && <p>{p.numberNote}</p>}
          {type === "re_registration" ? (
            <p className="text-xs text-muted-foreground">Re-registration keeps the existing number.</p>
          ) : p.suggestion ? (
            <button
              type="button"
              className="self-start text-xs text-primary underline underline-offset-4 hover:no-underline"
              onClick={() => {
                if (!no.current) return;
                no.current.value = p.suggestion!;
                no.current.focus();
              }}
            >
              Next free: <b>{p.suggestion}</b>
            </button>
          ) : (
            <p className="text-xs text-destructive">
              This institution&apos;s number format has no numbers left: set a longer one in Masters, or type a number.
            </p>
          )}
        </div>
      )}
      <Field label="Admission date">
        <DateField name="admissionDate" defaultValue={p.admissionDate} aria-invalid={bad("admissionDate")} />
      </Field>
    </>
  );
}
