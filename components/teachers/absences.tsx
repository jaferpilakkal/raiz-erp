import { DialogForm } from "@/components/books/DialogForm";
import { Dialog } from "@/components/Dialog";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { DateField } from "@/components/ui/date-field";
import { DescriptionList } from "@/components/ui/description-list";
import { EmptyState } from "@/components/ui/empty-state";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Radio } from "@/components/ui/radio";
import { Table } from "@/components/ui/table";
import { recordAbsenceAction } from "@/lib/actions/absences";
import type { AbsenceRow } from "@/lib/db/teachers/absences";
import { formatDate } from "@/lib/format";
import { daysText } from "@/lib/hr/days";
import type { AbsenceFigures } from "@/lib/teachers/absences";

const Leave = ({ approved }: { approved: boolean }) => (
  <Badge role={approved ? "success" : "danger"}>{approved ? "Approved" : "None"}</Badge>
);

/** The "Record absence" window (T9): one day, one or more children of the class. */
export const RecordAbsence = ({
  divisionId,
  students,
  today,
  closeHref,
}: {
  divisionId: string;
  students: { enrolmentId: string; name: string }[];
  today: string;
  closeHref: string;
}) => (
  <Dialog title="Record absence" closeHref={closeHref} closeButton={false}>
    <DialogForm action={recordAbsenceAction.bind(null, divisionId)} submit="Save" closeHref={closeHref}>
      <Field label="Date" required>
        <DateField name="day" defaultValue={today} max={today} required />
      </Field>
      <fieldset className="grid min-w-0 gap-1">
        <legend className="mb-1 text-sm font-semibold">Students (one or more)</legend>
        <div className="grid max-h-48 overflow-y-auto rounded-md border border-input px-3 py-1">
          {students.map((s) => (
            <Checkbox
              key={s.enrolmentId}
              name="enrolmentIds"
              value={s.enrolmentId}
              label={s.name}
              className="min-h-9"
            />
          ))}
        </div>
      </fieldset>
      <fieldset className="flex flex-wrap gap-4">
        <legend className="sr-only">Day</legend>
        <Radio label="Full day" name="length" value="full" defaultChecked />
        <Radio label="Half day" name="length" value="half" />
      </fieldset>
      <Field label="Reason" hint="With no reason it shows as “Not told”.">
        <Input name="reason" maxLength={300} />
      </Field>
      <Alert tone="warning">If the day is today and no leave covers it, Raiz emails the parent.</Alert>
    </DialogForm>
  </Dialog>
);

/** A child's year on T7: the three figures and the days they count, the newest first. */
export const AbsenceList = ({ figures, rows }: { figures: AbsenceFigures; rows: AbsenceRow[] }) => (
  <div className="grid gap-3" data-testid="student-absences">
    <DescriptionList
      inline
      items={[
        { label: "Days away", value: daysText(figures.away) },
        { label: "With approved leave", value: daysText(figures.approved) },
        { label: "Without", value: daysText(figures.without) },
      ]}
    />
    <Table
      label="Absences"
      rows={rows}
      rowId={(r) => r.id}
      empty={<EmptyState>No day away this year.</EmptyState>}
      columns={[
        { key: "date", header: "Date", type: "date", cell: (r) => formatDate(r.day) },
        { key: "day", header: "Day", phone: "line", cell: (r) => (r.half ? "Half" : "Full") },
        { key: "reason", header: "Reason", phone: "line", cell: (r) => r.reason ?? "Not told" },
        { key: "leave", header: "Leave", type: "status", cell: (r) => <Leave approved={r.approved} /> },
      ]}
    />
  </div>
);

/** The same days behind the switch (gap 15): a wrong one is removed. */
export const AbsenceFields = ({ rows, seen }: { rows: AbsenceRow[]; seen: string }) => (
  <>
    <input type="hidden" name="seen" value={seen} />
    <ul className="grid">
      {rows.map((r) => (
        <li
          key={r.id}
          className="flex flex-wrap items-center justify-between gap-x-4 border-b border-border py-2 text-sm"
        >
          <span>
            {[formatDate(r.day), r.half ? "Half day" : "Full day", r.reason, r.approved ? "Approved leave" : null]
              .filter(Boolean)
              .join(", ")}
          </span>
          <Checkbox name={`gone.${r.id}`} label="Remove" aria-label={`Remove the absence of ${formatDate(r.day)}`} />
        </li>
      ))}
    </ul>
  </>
);
