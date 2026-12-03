"use client";

import { Info } from "lucide-react";
import { useState, type ComponentProps } from "react";
import { Checkbox } from "@/components/ui/checkbox";
import type { ActionResult } from "@/lib/actions/auth";
import { Alert } from "@/components/ui/alert";
import { Money } from "@/components/ui/money";
import { EmptyState } from "@/components/ui/empty-state";
import { Tooltip } from "@/components/ui/tooltip";
import type { CorrectPreview, CorrectResult } from "@/lib/workflows/correct";
import { Table } from "@/components/ui/table";
import { LockSection } from "./LockSection";

const num = "text-right whitespace-nowrap";
// the right column is narrow at lg: compact cells, and a table that still does not fit scrolls inside the card
const table = `w-full text-sm [&_td:first-child]:pl-0 [&_td:last-child]:pr-0 [&_th:first-child]:pl-0 [&_th:last-child]:pr-0 [&_th]:bg-transparent [&_td]:px-2 [&_th]:px-2`;

/**
 * "Officer confirms" after approval (ADR-023): the record behind its switch. A grade or type change answers with the
 * new fees, shown here under the fields with the "I have checked the new fees" tick; saving again commits them.
 */
export function CorrectSection({
  onSave,
  onUnlock,
  fields,
  ...rest
}: Omit<ComponentProps<typeof LockSection>, "onSave"> & {
  onSave: (data: FormData) => Promise<ActionResult | CorrectResult>;
}) {
  const [preview, setPreview] = useState<CorrectPreview | null>(null);
  return (
    <LockSection
      {...rest}
      grid
      onUnlock={() => {
        setPreview(null);
        return onUnlock();
      }}
      onSave={async (data) => {
        const result = await onSave(data);
        setPreview(!result.ok && "preview" in result.error ? (result.error.preview ?? null) : null);
        return result;
      }}
      fields={
        <div
          className="contents"
          // another grade or type makes other fees: the shown ones no longer apply
          onChange={(e) => {
            const name = (e.target as HTMLInputElement).name;
            if (name === "gradeId" || name === "admissionType") setPreview(null);
          }}
        >
          {fields}
          {/* keyed by the fees shown: other fees are a new check, so a tick given for the old ones goes (Codex, #44) */}
          {preview && <FeeCheck key={preview.fees} p={preview} />}
        </div>
      }
    />
  );
}

function FeeCheck({ p }: { p: CorrectPreview }) {
  return (
    <div className="col-span-full flex flex-col gap-3 border-t pt-3 text-sm" data-testid="fee-check">
      <p className="font-medium">The new fees</p>
      {p.lines.length > 0 ? (
        <div className="overflow-x-auto">
          <Table
            label="The new fees, per year"
            rows={p.lines}
            rowId={(l) => l.key}
            empty={null}
            columns={[
              {
                key: "label",
                header: "Per year",
                cell: (l) => (
                  <>
                    {l.label}
                    {l.byHand && (
                      <>
                        {" "}
                        <Tooltip content="Set by hand; the sheet's figure now">
                          <button
                            type="button"
                            aria-label="Set by hand; the sheet's figure now"
                            className="inline-grid align-middle text-status-warning-text"
                          >
                            <Info aria-hidden="true" className="size-4" />
                          </button>
                        </Tooltip>
                      </>
                    )}
                  </>
                ),
              },
              { key: "before", header: "Now", type: "money", cell: (l) => l.before },
              { key: "after", header: "New", type: "money", cell: (l) => l.after },
            ]}
          />
        </div>
      ) : (
        <EmptyState>No fee line changes.</EmptyState>
      )}
      <div className="overflow-x-auto">
        <table className={table} data-testid="fee-check-totals">
          <thead>
            <tr>
              <th>Total</th>
              <th className="text-right">Now (AED)</th>
              <th className="text-right">New (AED)</th>
            </tr>
          </thead>
          <tbody>
            {p.yearly.map((y) => (
              <tr key={y.when} className={y.when === "Year" ? "font-semibold" : undefined}>
                <td>{y.when}</td>
                <td className={num}>
                  <Money value={y.before} bare />
                </td>
                <td className={num}>
                  <Money value={y.after} bare />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {p.division && (
        <Alert tone="warning">
          {p.division} is a division of the old grade: the student goes back to Approved, no division yet, and is
          allocated again. The ID and OT cards printed so far are kept as old versions.
        </Alert>
      )}
      <input type="hidden" name="fees" value={p.fees} />
      <Checkbox className="min-h-10 font-medium" name="checked" label="I have checked the new fees" />
    </div>
  );
}
