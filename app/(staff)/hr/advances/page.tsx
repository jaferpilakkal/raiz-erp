import { Plus } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ActionForm } from "@/components/ActionForm";
import { BooksHeader } from "@/components/books/BooksHeader";
import { DialogForm } from "@/components/books/DialogForm";
import { Dialog } from "@/components/Dialog";
import { AdvanceFields } from "@/components/hr/AdjustmentFields";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { DateText } from "@/components/ui/date-text";
import { EmptyState } from "@/components/ui/empty-state";
import { Field } from "@/components/ui/field";
import { Page } from "@/components/ui/page";
import { Select } from "@/components/ui/select";
import { Table, type Column } from "@/components/ui/table";
import { addAdvanceAction, removeAdvanceAction } from "@/lib/actions/hr";
import { requireUser } from "@/lib/auth";
import { authorize } from "@/lib/authz";
import { today } from "@/lib/db/applications";
import { leavePeople } from "@/lib/db/hr/leave";
import { advanceList, salaryMonths, type AdvanceRow } from "@/lib/db/hr/salaries";
import { hrScope } from "@/lib/db/hr/scope";
import { formatDate, formatMonth } from "@/lib/format";
import { monthsFrom } from "@/lib/hr/days";

const STATE = { open: "Open", recovered: "Recovered" } as const;
const over = ({ months, first }: AdvanceRow) =>
  months === 1 ? `1 month, ${formatMonth(first)}` : `${months} months, from ${formatMonth(first)}`;

/** H9, Advances: HR adds one, the accountant pays it out, the salary takes it back. */
export default async function AdvancesPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const user = await requireUser();
  const sp = await searchParams;
  const scope = await hrScope(user, typeof sp.institution === "string" ? sp.institution : undefined);
  if (!scope) notFound();
  const { all, one } = scope;
  const state = sp.state === "recovered" ? "recovered" : "open";
  const manages = authorize(user, "hr.manage", { institutionId: one.id }).ok;
  const adding = manages && sp.add !== undefined;
  const [rows, months, people] = await Promise.all([
    advanceList(one.id, state),
    adding ? salaryMonths(one.id, today()) : null,
    adding ? leavePeople(one.id, today()) : [],
  ]);
  const here = `/hr/advances?institution=${one.id}${state === "open" ? "" : `&state=${state}`}`;

  const columns: Column<AdvanceRow>[] = [
    { key: "who", header: "Who", cell: (a) => a.name },
    { key: "added", header: "Added", type: "date", cell: (a) => <DateText value={a.addedOn} /> },
    { key: "amount", header: "Amount", type: "fils", cell: (a) => a.fils },
    { key: "over", header: "Taken back over", cell: over },
    {
      key: "state",
      header: "State",
      type: "status",
      cell: (a) =>
        !a.paidOn ? (
          <Badge role="warning">To pay out</Badge>
        ) : a.owed > 0 ? (
          <Badge role="neutral">{`Paid out ${formatDate(a.paidOn)}`}</Badge>
        ) : (
          <Badge role="success">Recovered</Badge>
        ),
    },
    { key: "owed", header: "Still owed", type: "fils", cell: (a) => (a.paidOn ? Math.max(a.owed, 0) : 0) },
  ];
  if (manages && rows.some((a) => !a.paidOn))
    columns.push({
      key: "actions",
      header: "",
      type: "actions",
      cell: (a) =>
        !a.paidOn && (
          <ActionForm
            action={removeAdvanceAction.bind(null, a.id)}
            submit="Remove"
            className="flex flex-wrap justify-end gap-2 text-sm"
          >
            <span className="sr-only">{`The advance of ${a.name}, ${formatDate(a.addedOn)}`}</span>
          </ActionForm>
        ),
    });

  return (
    <Page template="list">
      <BooksHeader
        title="Advances"
        all={all}
        one={one}
        pick={
          <Field label="State">
            <Select name="state" defaultValue={state} className="w-auto">
              {Object.entries(STATE).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </Select>
          </Field>
        }
        actions={
          manages && (
            <Link href={`${here}&add=1`} scroll={false} className={buttonVariants()}>
              <Plus aria-hidden="true" />
              Add advance
            </Link>
          )
        }
      />
      <Table
        label="Advances"
        testId="advances"
        rows={rows}
        rowId={(a) => a.id}
        columns={columns}
        empty={
          <EmptyState centered>
            {state === "open" ? "Nobody owes an advance." : "No advance has been taken back in full yet."}
          </EmptyState>
        }
      />
      {months && (
        <Dialog title="Add advance" closeHref={here} closeButton={false}>
          <DialogForm action={addAdvanceAction.bind(null, one.id)} submit="Add" closeHref={here}>
            <AdvanceFields people={people} months={monthsFrom(months.drafts.at(-1)!, 12)} />
          </DialogForm>
        </Dialog>
      )}
    </Page>
  );
}
