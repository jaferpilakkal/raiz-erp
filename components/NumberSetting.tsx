"use client";

import { useState, type ReactNode } from "react";
import { Field } from "@/components/ui/field";
import { Help } from "@/components/ui/help";
import { Input } from "@/components/ui/input";
import { creditNoteFormat, receiptNoFormat, renderNumber } from "@/lib/applications/admission-no";

const SCHEMA = { receipt: receiptNoFormat, creditNote: creditNoteFormat };

/**
 * A number format and its first number behind the switch, with the number the format will give next shown live under
 * the format (plan §5). Unchanged, it is the server's own "next". Changed, a receipt's or credit note's next number is
 * worked out here, only for a format the server would accept (their counter does not depend on the format); an
 * admission number's counter depends on the numbers already given, which only the server knows, so nothing is shown.
 */
export function NumberSetting({
  formatName,
  formatLabel,
  formatDefault,
  startName,
  startDefault,
  yearStart,
  term,
  floor,
  next,
  kind,
  helpLabel,
  help,
}: {
  formatName: string;
  formatLabel: string;
  formatDefault: string;
  startName: string;
  startDefault: number;
  /** The start year of the current academic year; null when there is none (no preview then). */
  yearStart: number | null;
  /** The term of today's date, for {T}. */
  term: number;
  /** The lowest counter the next number can have, whatever the first number says. */
  floor: number;
  /** The next number for the saved format and first number; null when none is left. */
  next: string | null;
  /** Receipts and credit notes are previewed while changed; an admission number only as saved. */
  kind: "receipt" | "creditNote" | "admissionNo";
  helpLabel: string;
  help: ReactNode;
}) {
  const [format, setFormat] = useState(formatDefault);
  const [start, setStart] = useState(String(startDefault));
  const norm = format.trim().toUpperCase();
  const changed = norm !== formatDefault || Number(start) !== startDefault;
  const preview =
    yearStart == null
      ? null
      : !changed
        ? (next ?? "No numbers left in this format: set a longer one.")
        : kind === "admissionNo"
          ? null
          : SCHEMA[kind].safeParse(norm).success
            ? (renderNumber(norm, yearStart, term, Math.max(floor, Number(start) || 1)) ?? "No valid number yet")
            : "No valid number yet";
  return (
    <>
      <Field
        label={formatLabel}
        required
        hint={
          <span className="inline-flex items-center gap-2">
            {preview != null && <span data-testid={`${formatName}-next`}>Next: {preview}</span>}
            <Help label={helpLabel}>{help}</Help>
          </span>
        }
      >
        <Input
          name={formatName}
          defaultValue={formatDefault}
          required
          spellCheck={false}
          onChange={(e) => setFormat(e.target.value)}
        />
      </Field>
      <Field label="First number" required>
        <Input
          name={startName}
          type="number"
          min={1}
          max={999999}
          defaultValue={startDefault}
          required
          onChange={(e) => setStart(e.target.value)}
        />
      </Field>
    </>
  );
}
