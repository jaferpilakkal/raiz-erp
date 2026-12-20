import { Plus } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { BooksHeader } from "@/components/books/BooksHeader";
import { DialogForm } from "@/components/books/DialogForm";
import { Dialog } from "@/components/Dialog";
import { DocumentUpload } from "@/components/DocumentUpload";
import { WARNING_COLUMNS } from "@/components/hr/warnings";
import { buttonVariants } from "@/components/ui/button";
import { DateField } from "@/components/ui/date-field";
import { EmptyState } from "@/components/ui/empty-state";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Page } from "@/components/ui/page";
import { Select } from "@/components/ui/select";
import { Table } from "@/components/ui/table";
import { addWarningAction } from "@/lib/actions/hr";
import { requireUser } from "@/lib/auth";
import { authorize } from "@/lib/authz";
import { today } from "@/lib/db/applications";
import { appraisalPeople, warningList } from "@/lib/db/hr/appraisals";
import { hrScope } from "@/lib/db/hr/scope";
import { hrYears, inYear } from "@/lib/db/hr/years";
import { formatYear } from "@/lib/format";

/** H11, the written warnings: each one is kept in the person's profile and seen in their login. */
export default async function WarningsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const user = await requireUser();
  const sp = await searchParams;
  const scope = await hrScope(user, typeof sp.institution === "string" ? sp.institution : undefined);
  if (!scope) notFound();
  const { all, one } = scope;
  const day = today();
  const manages = authorize(user, "hr.manage", { institutionId: one.id }).ok;
  const adding = manages && sp.add !== undefined;
  const [found, years, people] = await Promise.all([
    warningList(one.id),
    hrYears(one.id, day),
    adding ? appraisalPeople(one.id, day) : [],
  ]);
  const { year, rows, offered } = inYear(years, sp.year, found, (w) => w.givenOn);
  const here = `/hr/warnings?institution=${one.id}&year=${year.id}`;
  return (
    <Page template="list">
      <BooksHeader
        title="Warnings"
        all={all}
        one={one}
        pick={
          <Field label="Year">
            <Select name="year" defaultValue={year.id} className="w-auto">
              {offered.map((y) => (
                <option key={y.id} value={y.id}>
                  {formatYear(y.label)}
                </option>
              ))}
            </Select>
          </Field>
        }
        actions={
          manages && (
            <Link href={`${here}&add=1`} scroll={false} className={buttonVariants()}>
              <Plus aria-hidden="true" />
              Add warning
            </Link>
          )
        }
      />
      <Table
        label="Warnings"
        testId="warnings"
        showCount
        rows={rows}
        rowId={(w) => w.id}
        columns={[
          {
            key: "who",
            header: "Who",
            cell: (w) => (
              <Link href={`/hr/staff/${w.employmentId}`} prefetch={false} className="font-semibold hover:underline">
                {w.name}
              </Link>
            ),
          },
          ...WARNING_COLUMNS,
        ]}
        empty={<EmptyState centered>{`No warning in ${formatYear(year.label)}.`}</EmptyState>}
      />
      {adding && (
        <Dialog title="Add warning" closeHref={here} closeButton={false}>
          <DialogForm action={addWarningAction} submit="Add warning" closeHref={here}>
            <Field label="Who" required>
              <Select name="employmentId" defaultValue="" required>
                <option value="">Choose</option>
                {people.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Date" required>
              <DateField name="givenOn" defaultValue={day} max={day} required />
            </Field>
            <Field label="Reason" required>
              <Input name="reason" maxLength={500} required />
            </Field>
            <DocumentUpload docKey="warning" label="File, if any" />
            <p className="text-sm text-muted-foreground">
              Whoever has a login sees it on My page. It does not touch the salary: a deduction is added by hand.
            </p>
          </DialogForm>
        </Dialog>
      )}
    </Page>
  );
}
