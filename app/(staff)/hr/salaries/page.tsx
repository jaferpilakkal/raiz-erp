import { Plus } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ActionForm } from "@/components/ActionForm";
import { BooksHeader } from "@/components/books/BooksHeader";
import { DialogForm } from "@/components/books/DialogForm";
import { Dialog } from "@/components/Dialog";
import { PaidDialog } from "@/components/hr/PaidDialog";
import { AdvanceFields, ArrearFields, BonusFields, DeductionFields } from "@/components/hr/AdjustmentFields";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { ExportMenu } from "@/components/ui/export-menu";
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
  finalizeMonthAction,
  removeAdjustmentAction,
} from "@/lib/actions/hr";
import { requireUser } from "@/lib/auth";
import { authorize } from "@/lib/authz";
import { today } from "@/lib/db/applications";
import { draftOf, leaversOf, salaryMonths, seenIn, sheetOf, withoutEmail, type SheetRow } from "@/lib/db/hr/salaries";
import { hrScope } from "@/lib/db/hr/scope";
import { formatDate, formatFils, formatMonth } from "@/lib/format";
import { monthsFrom } from "@/lib/hr/days";
import { below85, FIGURES } from "@/lib/payroll";

const ADD = {
  bonus: { label: "Add bonus", action: addBonusAction, fields: BonusFields },
  deduction: { label: "Add deduction", action: addDeductionAction, fields: DeductionFields },
  arrear: { label: "Add arrear", action: addArrearAction, fields: ArrearFields },
} as const;

type Key = (typeof FIGURES)[number][0];
const people = (n: number) => `${n} ${n === 1 ? "person" : "people"}`;

/**
 * H7 and H8, the month's salaries: the draft fills itself from salaries, leave and advances, and HR adds the rest;
 * finalized, the sheet stays as it was. The accountant opens finalized months only.
 */
export default async function SalariesPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const user = await requireUser();
  const sp = await searchParams;
  const scope = await hrScope(user, typeof sp.institution === "string" ? sp.institution : undefined, ["hr.sheet"]);
  if (!scope) notFound();
  const { all, one } = scope;
  const { runs, drafts } = await salaryMonths(one.id, today());
  const reads = authorize(user, "hr.read", { institutionId: one.id }).ok;
  const manages = authorize(user, "hr.manage", { institutionId: one.id }).ok;
  const pays = authorize(user, "accounts.use", { institutionId: one.id }).ok;
  const months = [...(reads ? drafts : []), ...runs.map((r) => r.month)];
  // the month that still waits for somebody: one finalized and not paid, else the draft
  const month = months.find((m) => m === sp.month) ?? (reads && runs.find((r) => !r.paidOn)?.month) ?? months[0];
  if (!month)
    return (
      <Page template="list">
        <BooksHeader title="Salaries" all={all} one={one} />
        <EmptyState centered>No month is finalized here yet.</EmptyState>
      </Page>
    );
  const run = runs.find((r) => r.month === month);
  const [rows, leavers] = await Promise.all([
    run ? sheetOf(run.id) : (draftOf(one.id, month) as Promise<SheetRow[]>),
    reads ? leaversOf(one.id, month) : [],
  ]);

  // the slips that no email takes: HR prints them
  const noEmail = run && reads ? await withoutEmail(rows.map((r) => r.id)) : new Set<string>();

  const here = `/hr/salaries?institution=${one.id}&month=${month}`;
  const name = formatMonth(month);
  const open = manages && !run && rows.length > 0;
  const add = open && typeof sp.add === "string" && Object.hasOwn(ADD, sp.add) ? ADD[sp.add as keyof typeof ADD] : null; // prettier-ignore
  const asked = rows.find((r) => r.id === sp.who);
  const about = FIGURES.find(([key]) => key === sp.figure);
  const total = (key: Key) => rows.reduce((s, r) => s + r.line[key], 0);
  const finalizes = open && month <= today().slice(0, 7);
  const paying = pays && run && !run.paidOn && sp.paid !== undefined ? run : null;

  const columns: TableColumn<SheetRow>[] = [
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
    ...FIGURES.map(([key, header, name]): TableColumn<SheetRow> => ({
      key,
      header,
      phone: key === "net" ? "end" : "tile",
      type: "numeric",
      cell: (r) =>
        (r.line[key] !== 0 || key === "pay" || key === "net") && (
          <span className={key === "net" ? "font-semibold" : undefined}>
            <Link
              href={`${here}&who=${r.id}&figure=${key}`}
              scroll={false}
              prefetch={false}
              className="rounded-sm hover:underline"
            >
              <Money fils bare value={r.line[key]} />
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
                {months.map((m) => (
                  <option key={m} value={m}>
                    {formatMonth(m)}
                  </option>
                ))}
              </Select>
            </Field>
            <Badge role={run?.paidOn ? "success" : run ? "warning" : "neutral"}>
              {run?.paidOn
                ? `Paid ${formatDate(run.paidOn)}`
                : run
                  ? `Finalized ${formatDate(run.finalizedOn)}${pays ? "" : ", to be paid by the accountant"}`
                  : "Draft"}
            </Badge>
          </>
        }
        actions={
          <div className="flex flex-wrap gap-2">
            {open &&
              [...Object.entries(ADD).map(([key, a]) => [key, a.label]), ["advance", "Add advance"]].map(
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
            {finalizes && (
              <Link href={`${here}&finalize=1`} scroll={false} prefetch={false} className={buttonVariants()}>
                Finalize
              </Link>
            )}
            {run && reads && (
              <a
                href={`/api/salary-slips/${run.id}`}
                target="_blank"
                rel="noreferrer"
                className={buttonVariants({ variant: "secondary" })}
              >
                Salary slips (PDF)
              </a>
            )}
            {run && <ExportMenu href={`/api/hr/salaries/export?institution=${one.id}&month=${month}`} />}
            {run && !run.paidOn && pays && (
              <Link href={`${here}&paid=1`} scroll={false} prefetch={false} className={buttonVariants()}>
                Paid
              </Link>
            )}
          </div>
        }
      />
      <Table
        label={`Salaries of ${name}`}
        testId="salaries"
        tiles="Show every figure"
        caption="Amounts in AED. Pressing a figure shows where it comes from."
        rows={rows}
        rowId={(r) => r.id}
        person={(r) => r.name}
        columns={columns}
        totals={{
          who: people(rows.length),
          ...Object.fromEntries(
            FIGURES.map(([key]) => [key, total(key) !== 0 && <Money key={key} fils bare value={total(key)} />]),
          ),
        }}
        empty={
          <EmptyState centered>
            {`Nobody has a salary in ${name} yet. Whoever is employed to the end of the month is in it.`}
          </EmptyState>
        }
      />
      {noEmail.size > 0 && (
        <p className="mt-3 text-sm text-muted-foreground" data-testid="slips-to-print">
          Slips to print, no email:{" "}
          {rows
            .filter((r) => noEmail.has(r.id))
            .map((r, i) => (
              <span key={r.id}>
                {i > 0 && ", "}
                <a href={`/api/salary-slips/${r.lineId}`} target="_blank" rel="noreferrer" className="underline">
                  {r.name}
                </a>
              </span>
            ))}
        </p>
      )}
      {leavers.length > 0 && (
        <ul className="mt-3 grid gap-1 text-sm text-muted-foreground" data-testid="leavers">
          {leavers.map((l) => (
            <li key={l.id}>
              {`${l.name} is not here: the last salary ${l.finalizedOn ? "was" : "is"} finalized on its own. `}
              <Link href={`/hr/staff/${l.id}/last-salary`} prefetch={false} className="underline">
                Last salary
              </Link>
            </li>
          ))}
        </ul>
      )}
      {add && (
        <Dialog title={`${add.label}, ${name}`} closeHref={here} closeButton={false}>
          <DialogForm action={add.action.bind(null, one.id)} submit="Add" closeHref={here}>
            <input type="hidden" name="month" value={month} />
            <add.fields people={rows} />
          </DialogForm>
        </Dialog>
      )}
      {open && sp.add === "advance" && (
        <Dialog title="Add advance" closeHref={here} closeButton={false}>
          <DialogForm action={addAdvanceAction.bind(null, one.id)} submit="Add" closeHref={here}>
            <AdvanceFields people={rows} months={monthsFrom(month, 12)} />
          </DialogForm>
        </Dialog>
      )}
      {asked && about && (asked.line[about[0]] !== 0 || about[0] === "pay" || about[0] === "net") && (
        <Dialog title={`${asked.name}: ${about[2]}, ${name}`} closeHref={here}>
          <WhereFrom row={asked} of={about[0]} removes={open} leaves={`/hr/leave?institution=${one.id}`} slip={reads} />
        </Dialog>
      )}
      {finalizes && sp.finalize !== undefined && (
        <Finalize rows={rows} month={month} institutionId={one.id} closeHref={here} />
      )}
      {paying && <PaidDialog run={paying} of={name} rows={rows} institutionId={one.id} closeHref={here} />}
    </Page>
  );
}

/** What a figure is made of, each part with its sum; HR takes off again what was added to this month by mistake. */
function WhereFrom({
  row,
  of,
  removes,
  leaves,
  slip,
}: {
  row: SheetRow;
  of: Key;
  removes: boolean;
  leaves: string;
  slip: boolean;
}) {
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
            <Money fils bare value={line[of]} />
          </li>
        )}
      </ul>
      {line.carried < 0 && (of === "pay" || of === "net") && (
        <p className="text-muted-foreground">
          The deductions come to more than the gross pay. The rest, <Money fils value={-line.carried} />, comes off next
          month.
        </p>
      )}
      {slip && row.lineId && of === "net" && (
        <a
          href={`/api/salary-slips/${row.lineId}`}
          target="_blank"
          rel="noreferrer"
          className={buttonVariants({ variant: "secondary", className: "justify-self-start" })}
        >
          Salary slip (PDF)
        </a>
      )}
    </div>
  );
}

/** H8, step 1: what to look at before the month is fixed for good. Only an advance nobody has paid out stops it. */
function Finalize({
  rows,
  month,
  institutionId,
  closeHref,
}: {
  rows: SheetRow[];
  month: string;
  institutionId: string;
  closeHref: string;
}) {
  const name = formatMonth(month);
  const waiting = rows.flatMap((r) => r.waiting);
  const unverified = rows.filter((r) => r.unverified.length);
  const less = rows.filter((r) => below85(r.line));
  const byHand = rows.filter((r) => r.byHand && r.line.net > 0);
  const looks = unverified.length + less.length + byHand.length > 0;
  return (
    <Dialog title={`Finalize ${name}?`} closeHref={closeHref} closeButton={waiting.length > 0}>
      <div className="mb-4 grid gap-4 text-sm">
        <p>
          {people(rows.length)}, <Money fils value={rows.reduce((s, r) => s + r.line.net, 0)} /> to pay. After this,{" "}
          {name} never changes: a correction goes into the next month.
        </p>
        {looks && (
          <div className="grid gap-2" data-testid="look-first">
            <h3 className="font-semibold">Look at these first</h3>
            <ul className="grid list-disc gap-1 pl-5">
              {unverified.map((r) => (
                <li key={`v${r.id}`}>
                  {r.name} has a leave nobody verified. It counts as unpaid, off the basic salary.{" "}
                  <Link
                    href={`/hr/leave?institution=${institutionId}&leave=${r.unverified[0].id}`}
                    className="underline"
                  >
                    Verify
                  </Link>
                </li>
              ))}
              {less.map((r) => (
                <li key={`l${r.id}`}>
                  {r.name}&apos;s net pay is {Math.floor((r.line.net * 100) / r.line.pay)}% of the gross pay, because of
                  an advance repayment. The law counts less than 85% as not paid.
                </li>
              ))}
              {byHand.map((r) => (
                <li key={`h${r.id}`}>
                  {r.name} has no ministry number and is left out of the bank file: pay{" "}
                  <Money fils value={r.line.net} /> by hand.
                </li>
              ))}
            </ul>
          </div>
        )}
        {waiting.length > 0 && (
          <div className="grid gap-2" role="alert">
            <p className="font-semibold">{name} cannot be finalized yet. These advances are not paid out:</p>
            <ul className="grid list-disc gap-1 pl-5">
              {waiting.map((a) => (
                <li key={a.id}>{`${a.name}, ${formatFils(a.fils)}`}</li>
              ))}
            </ul>
            <p>
              The accountant pays them out in Accounts, or you remove them in{" "}
              <Link href={`/hr/advances?institution=${institutionId}`} className="underline">
                Advances
              </Link>
              .
            </p>
          </div>
        )}
      </div>
      {waiting.length === 0 && (
        <DialogForm
          action={finalizeMonthAction.bind(null, institutionId)}
          submit={`Finalize ${name}`}
          closeHref={closeHref}
        >
          <input type="hidden" name="month" value={month} />
          <input type="hidden" name="seen" value={seenIn(rows)} />
        </DialogForm>
      )}
    </Dialog>
  );
}
