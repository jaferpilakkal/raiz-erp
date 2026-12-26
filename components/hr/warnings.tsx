import { Checkbox } from "@/components/ui/checkbox";
import { DateField } from "@/components/ui/date-field";
import { DateText } from "@/components/ui/date-text";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { MetaList } from "@/components/ui/meta-list";
import { ROW_LINK, type Column } from "@/components/ui/table";
import type { WarningRow } from "@/lib/db/hr/appraisals";
import { formatDate } from "@/lib/format";

/** A warning's columns as H11, a profile and My page list them. */
export const WARNING_COLUMNS: Column<WarningRow>[] = [
  { key: "date", header: "Date", phone: "line", type: "date", cell: (w) => <DateText value={w.givenOn} /> },
  { key: "reason", header: "Reason", phone: "line", cell: (w) => w.reason },
  {
    key: "file",
    header: "File",
    cell: (w) =>
      w.hasFile && (
        <a
          href={`/api/staff-warnings/${w.id}`}
          target="_blank"
          rel="noreferrer"
          className={ROW_LINK}
          aria-label={`Open the file of the warning of ${formatDate(w.givenOn)}`}
        >
          Open
        </a>
      ),
  },
  {
    key: "by",
    header: "Added by",
    cell: (w) =>
      w.addedBy && (
        <MetaList>
          <span className="text-sm text-foreground">{w.addedBy}</span>
          {w.addedAs}
        </MetaList>
      ),
  },
];

/** A person's warnings behind the profile's switch. */
export const WarningFields = ({ warnings, today }: { warnings: WarningRow[]; today: string }) =>
  warnings.length ? (
    warnings.map((w) => (
      <div key={w.id} className="grid items-end gap-3 border-b border-border pb-4 sm:grid-cols-[auto_1fr_auto]">
        <Field label="Date" required>
          <DateField name={`givenOn.${w.id}`} defaultValue={w.givenOn} max={today} required />
        </Field>
        <Field label="Reason" required>
          <Input name={`reason.${w.id}`} defaultValue={w.reason} maxLength={500} required />
        </Field>
        <Checkbox name={`gone.${w.id}`} label="Remove" aria-label={`Remove the warning of ${formatDate(w.givenOn)}`} />
      </div>
    ))
  ) : (
    <p className="text-sm">No warning. One is added in Warnings.</p>
  );
