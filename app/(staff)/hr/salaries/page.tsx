import { Plus } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ActionForm } from "@/components/ActionForm";
import { BooksHeader } from "@/components/books/BooksHeader";
import { DialogForm } from "@/components/books/DialogForm";
import { Dialog } from "@/components/Dialog";
import { AdvanceFields, ArrearFields, BonusFields, DeductionFields } from "@/components/hr/AdjustmentFields";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Field } from "@/components/ui/field";
import { MetaList } from "@/components/ui/meta-list";
import { Money } from "@/components/ui/money";
import { Page } from "@/components/ui/page";
import { Select } from "@/components/ui/select";
import { Table, type Column as TableColumn } from "@/components/ui/table";
import {
  addAdvanceAction,
  addArrearAction,
  addBonusAction,
  addDeductionAction,
  removeAdjustmentAction,
} from "@/lib/actions/hr";
import { requireUser } from "@/lib/auth";
import { authorize } from "@/lib/authz";
import { today } from "@/lib/db/applications";
import { draftOf, salaryMonths, type DraftRow } from "@/lib/db/hr/salaries";
import { hrScope } from "@/lib/db/hr/scope";
import { formatDate, formatMonth } from "@/lib/format";
import { monthsFrom } from "@/lib/hr/days";
import { below85, type Column, type Line } from "@/lib/payroll";

/** The figures of the sheet in the drawing's order (H7), and what each one's dialog calls it. */
const FIGURES: [keyof Line & string, header: string, name: string][] = [
  ["basic", "Basic", "basic salary"],
  ["allowances", "Allowances", "allowances"],
  ["leave", "Unpaid leave", "unpaid leave"],
  ["bonus", "Bonus", "bonus"],
  ["deduction", "Deduction", "deduction"],
  ["arrears", "Arrears", "arrears"],
  ["pay", "Month's pay", "month's pay"],
  ["advance", "Advance", "advance"],
  ["net", "To receive", "to receive"],
];
type Figure = Column | "pay" | "net";
const figure = (l: Line, key: string) => l[key as Figure];

const ADD = {
  bonus: { label: "Add bonus", action: addBonusAction, fields: BonusFields },
  deduction: { label: "Add deduction", action: addDeductionAction, fields: DeductionFields },
  arrear: { label: "Add arrear", action: addArrearAction, fields: ArrearFields },
} as const;

/** H7, the month's salaries: the draft fills itself from salaries, leave and advances, and HR adds the rest. */
export default async function SalariesPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const user = await requireUser();
  const sp = await searchParams;
  const scope = await hrScope(user, typeof sp.institution === "string" ? sp.institution : undefined);
  if (!scope) notFound();
  const { all, one } = scope;
  const { drafts } = await salaryMonths(one.id, today());
  const month = drafts.find((m) => m === sp.month) ?? drafts[0];
  const rows = await draftOf(one.id, month);
  const manages = authorize(user, "hr.manage", { institutionId: one.id }).ok;

  const here = `/hr/salaries?institution=${one.id}&month=${month}`;
  const people = rows.map((r) => ({ id: r.id, name: r.name }));
  const add = manages && typeof sp.add === "string" && Object.hasOwn(ADD, sp.add) ? ADD[sp.add as keyof typeof ADD] : null; // prettier-ignore
  const asked = rows.find((r) => r.id === sp.who);
  const about = FIGURES.find(([key]) => key === sp.figure);
  const total = (key: string) => rows.reduce((s, r) => s + figure(r.line, key), 0);

  const columns: TableColumn<DraftRow>[] = [
    {
      key: "who",
      header: "Who",
      cell: (r) => (
        <div className="py-1">
          <Link href={`/hr/staff/${r.id}`} prefetch={false} className="font-semibold hover:underline">
            {r.name}
          </Link>
          <MetaList>
            {r.jobTitle}
            {r.joinedOn.startsWith(month) && `joined ${formatDate(r.joinedOn)}`}
          </MetaList>
        </div>
      ),
    },
    ...FIGURES.map(([key, header, name]): TableColumn<DraftRow> => ({
      key,
      header,
      type: "numeric",
      cell: (r) =>
        (figure(r.line, key) !== 0 || key === "pay" || key === "net") && (
          <span className={key === "net" ? "font-semibold" : undefined}>
            <Link
              href={`${here}&who=${r.id}&figure=${key}`}
              scroll={false}
              prefetch={false}
              className="rounded-sm hover:underline"
            >
              <Money fils bare value={figure(r.line, key)} />
              <span className="sr-only">{`, ${name} of ${r.name}`}</span>
            </Link>
            {key === "net" && below85(r.line) && (
              <span className="block">
                <Badge role="warning">{`${Math.floor((r.line.net * 100) / r.line.pay)}%`}</Badge>
              </span>
            )}
          </span>
        ),
    })),
  ];

  return (
    <Page template="list">
      <BooksHeader
        title="Salaries"
        all={all}
        one={one}
        pick={
          <>
            <Field label="Month">
              <Select name="month" defaultValue={month} className="w-auto">
                {drafts.map((m) => (
                  <option key={m} value={m}>
                    {formatMonth(m)}
                  </option>
                ))}
              </Select>
            </Field>
            <Badge role="neutral">Draft</Badge>
          </>
        }
        actions={
          manages &&
          rows.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {[...Object.entries(ADD).map(([key, a]) => [key, a.label]), ["advance", "Add advance"]].map(
                ([key, label]) => (
                  <Link
                    key={key}
                    href={`${here}&add=${key}`}
                    scroll={false}
                    className={buttonVariants({ variant: "secondary" })}
                  >
                    <Plus aria-hidden="true" />
                    {label}
                  </Link>
                ),
              )}
            </div>
          )
        }
      />
      <Table
        label={`Salaries of ${formatMonth(month)}`}
        testId="salaries"
        caption="Amounts in AED. Pressing a figure shows where it comes from."
        rows={rows}
        rowId={(r) => r.id}
        columns={columns}
        totals={{
          who: rows.length === 1 ? "1 person" : `${rows.length} people`,
          ...Object.fromEntries(
            FIGURES.map(([key]) => [key, total(key) !== 0 && <Money key={key} fils bare value={total(key)} />]),
          ),
        }}
        empty={
          <EmptyState centered>
            {`Nobody has a salary in ${formatMonth(month)} yet. Whoever is employed to the end of the month is in it.`}
          </EmptyState>
        }
      />
      {add && (
        <Dialog title={`${add.label}, ${formatMonth(month)}`} closeHref={here} closeButton={false}>
          <DialogForm action={add.action.bind(null, one.id)} submit="Add" closeHref={here}>
            <input type="hidden" name="month" value={month} />
            <add.fields people={people} />
          </DialogForm>
        </Dialog>
      )}
      {manages && sp.add === "advance" && (
        <Dialog title="Add advance" closeHref={here} closeButton={false}>
          <DialogForm action={addAdvanceAction.bind(null, one.id)} submit="Add" closeHref={here}>
            <AdvanceFields people={people} months={monthsFrom(month, 12)} />
          </DialogForm>
        </Dialog>
      )}
      {asked && about && (
        <Dialog title={`${asked.name}: ${about[2]}, ${formatMonth(month)}`} closeHref={here}>
          <WhereFrom row={asked} of={about[0]} removes={manages} leaves={`/hr/leave?institution=${one.id}`} />
        </Dialog>
      )}
    </Page>
  );
}

/** What a figure is made of, each part with its sum; HR takes off again what was added to this month by mistake. */
function WhereFrom({ row, of, removes, leaves }: { row: DraftRow; of: string; removes: boolean; leaves: string }) {
  const { line } = row;
  const items = line.items.filter((i) => of === "net" || (of === "pay" ? i.column !== "advance" : i.column === of));
  return (
    <div className="grid gap-3 text-sm">
      <ul className="divide-y">
        {items.map((i, n) => (
          <li key={n} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 py-2">
            <span>
              {i.what}
              {i.how && <span className="block text-xs text-muted-foreground">{i.how}</span>}
              {i.column === "leave" && row.unverified.some((l) => l.id === i.ref) && (
                <Link href={`${leaves}&leave=${i.ref}`} className="block text-xs underline">
                  Nobody verified it yet
                </Link>
              )}
            </span>
            <span className="flex items-center gap-3">
              <Money fils bare value={i.fils} />
              {removes && i.ref && row.added.includes(i.ref) && (
                <ActionForm action={removeAdjustmentAction.bind(null, i.ref)} submit="Remove" />
              )}
            </span>
          </li>
        ))}
        {items.length > 1 && (
          <li className="flex justify-between gap-4 py-2 font-semibold">
            Together
            <Money fils bare value={figure(line, of)} />
          </li>
        )}
      </ul>
      {line.carried < 0 && (of === "pay" || of === "net") && (
        <p className="text-muted-foreground">
          More is taken off than the pay comes to. The rest, <Money fils value={-line.carried} />, comes off next month.
        </p>
      )}
    </div>
  );
}
