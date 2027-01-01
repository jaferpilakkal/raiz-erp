import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { ActionForm } from "@/components/ActionForm";
import { DialogForm } from "@/components/books/DialogForm";
import { Dialog } from "@/components/Dialog";
import { PaidDialog } from "@/components/hr/PaidDialog";
import { BonusFields, DeductionFields } from "@/components/hr/AdjustmentFields";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { InstitutionName } from "@/components/ui/institution-name";
import { MetaList } from "@/components/ui/meta-list";
import { Money } from "@/components/ui/money";
import { Page } from "@/components/ui/page";
import { PageHeader } from "@/components/ui/page-header";
import { addBonusAction, addDeductionAction, finalizeLastAction, removeAdjustmentAction } from "@/lib/actions/hr";
import { requireUser } from "@/lib/auth";
import { authorize } from "@/lib/authz";
import { today } from "@/lib/db/applications";
import { goLiveOf } from "@/lib/db/books/scope";
import { advancesOf, draftOf, lastSalaryOf, seenIn, sheetOf, type SheetRow } from "@/lib/db/hr/salaries";
import { staffRecord } from "@/lib/db/hr/staff";
import { formatDate, formatFils, formatMonth } from "@/lib/format";
import { daysAfter, employedIn, paidDays } from "@/lib/hr/days";

const ADD = {
  bonus: { label: "Add bonus", action: addBonusAction, fields: BonusFields },
  deduction: { label: "Add deduction", action: addDeductionAction, fields: DeductionFields },
} as const;

/** H5, step 2: the last salary of whoever left, worked out on its own beside the month. */
export default async function LastSalaryPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ dialog?: string | string[] }>;
}) {
  const [{ id }, { dialog }] = await Promise.all([params, searchParams]);
  const user = await requireUser();
  const r = z.uuid().safeParse(id).success ? await staffRecord(id) : null;
  if (!r || !authorize(user, "hr.read", r.member).ok) notFound();
  const { member: m } = r;
  const last = await lastSalaryOf(m, today());
  if (!last || !m.lastDay || !m.joinedOn) notFound();
  const { run, month, before } = last;
  const [[row], advances, goLive] = await Promise.all([
    run ? sheetOf(run.id) : (draftOf(m.institutionId, month, { only: id }) as Promise<SheetRow[]>),
    advancesOf([id]),
    goLiveOf(m.institutionId),
  ]);
  const { line } = row;
  const booked = goLive && goLive <= (run?.finalizedOn ?? today()); // Finalize writes it there, once the books started

  const here = `/hr/staff/${id}/last-salary`;
  const manages = authorize(user, "hr.manage", m).ok;
  const pays = authorize(user, "accounts.use", m).ok;
  const open = manages && !run;
  const ready = open && m.lastDay <= today() && !before && !row.waiting.length;
  const add = open && typeof dialog === "string" && Object.hasOwn(ADD, dialog) ? ADD[dialog as keyof typeof ADD] : null;
  const link = (key: string, label: string, primary = false) => (
    <Link
      href={`${here}?dialog=${key}`}
      scroll={false}
      prefetch={false}
      className={buttonVariants({ variant: primary ? "primary" : "secondary" })}
    >
      {label}
    </Link>
  );
  const employed = employedIn(month, m.joinedOn, m.lastDay);
  // what is taken back at Finalize is in the books from then on, so only a draft still has it to take off
  const owed = advances.reduce((s, a) => s + (a.paidOn ? a.owed : 0), 0) + (run ? 0 : line.advance);
  const of = (column: string) => line.items.filter((i) => i.column === column);

  return (
    <Page template="record" className="grid gap-5">
      <PageHeader
        title="Last salary"
        dock
        breadcrumb={[
          { label: "Staff", href: `/hr/staff?institution=${m.institutionId}` },
          { label: m.fullName, href: `/hr/staff/${id}` },
          { label: "Last salary" },
        ]}
        status={
          <Badge role={run?.paidOn ? "success" : "warning"}>
            {run?.paidOn
              ? `Paid ${formatDate(run.paidOn)}`
              : run
                ? `Finalized ${formatDate(run.finalizedOn)}${pays ? "" : ", to be paid by the accountant"}`
                : `Due by ${formatDate(daysAfter(m.lastDay, 14))}`}
          </Badge>
        }
        meta={
          <MetaList>
            <InstitutionName name={r.institutionName} />
            {m.fullName}
            {row.jobTitle}
            {`left ${formatDate(m.lastDay)}`}
          </MetaList>
        }
        actions={
          <div className="flex flex-wrap gap-2 max-md:contents">
            {open && Object.entries(ADD).map(([key, a]) => <span key={key}>{link(key, a.label)}</span>)}
            {ready && link("finalize", "Finalize last salary", true)}
            {run && (
              <a
                href={`/api/salary-slips/${run.lineId}`}
                target="_blank"
                rel="noreferrer"
                className={buttonVariants({ variant: "secondary" })}
              >
                Salary slip (PDF)
              </a>
            )}
            {run && !run.paidOn && pays && link("paid", "Paid", true)}
          </div>
        }
      />
      <div className="grid max-w-2xl gap-4 text-sm">
        <ul className="divide-y border-y max-md:border-y-0" data-surface="" data-testid="last-salary">
          {employed && (
            <Part
              what={`${formatDate(employed.from)} to ${formatDate(employed.to)}`}
              how={`${paidDays(month, m.joinedOn, m.lastDay)} days of 30`}
              fils={line.basic + line.allowances}
            />
          )}
          {[...of("leave"), ...of("bonus"), ...of("deduction"), ...of("arrears")].map((i, n) => (
            <Part key={n} what={i.what} how={i.how} fils={i.fils}>
              {open && i.ref && row.added.includes(i.ref) && (
                <ActionForm action={removeAdjustmentAction.bind(null, i.ref)} submit="Remove" />
              )}
            </Part>
          ))}
          {!of("arrears").length && <Part what="Arrears" fils={0} />}
          {of("advance").length ? (
            of("advance").map((i, n) => (
              <Part
                key={n}
                what={i.what}
                how={owed > 0 ? "as much as the pay allows" : "all that was still owed"}
                fils={i.fils}
              />
            ))
          ) : (
            <Part what="Advance still owed" fils={0} />
          )}
          <li className="flex justify-between gap-4 py-2 font-semibold">
            Net pay
            <Money fils bare value={line.net} />
          </li>
        </ul>
        {row.unverified.length > 0 && (
          <p>
            A leave of this month is not verified. It counts as unpaid, off the basic salary.{" "}
            <Link href={`/hr/leave?institution=${m.institutionId}&leave=${row.unverified[0].id}`} className="underline">
              Verify
            </Link>
          </p>
        )}
        {!run && row.waiting.length > 0 && (
          <p role="alert">
            {`It cannot be finalized yet. An advance is not paid out: ${row.waiting.map((a) => formatFils(a.fils)).join(", ")}. The accountant pays it out in Accounts, or you remove it in `}
            <Link href={`/hr/advances?institution=${m.institutionId}`} className="underline">
              Advances
            </Link>
            .
          </p>
        )}
        {!run && before && <p role="alert">{`Finalize ${formatMonth(before)} first, with everybody else.`}</p>}
        {!run && m.lastDay > today() && <p>{`It can be finalized from ${formatDate(m.lastDay)} on.`}</p>}
        {owed > 0 && (
          <p>
            <Money fils value={owed} /> of an advance is still owed after this. It stays in Accounts, as owed by{" "}
            {m.fullName}, until it is paid back.
          </p>
        )}
        {line.carried < 0 && (
          <p>
            <Money fils value={-line.carried} /> more was paid than is due.{" "}
            {booked
              ? `${run ? "It is" : "Finalize puts it"} in Accounts, as owed by ${m.fullName}, until it is paid back.`
              : `Ask ${m.fullName} for it.`}
          </p>
        )}
        <p className="text-muted-foreground">
          The law gives 14 days after the last working day.{" "}
          {m.leavingReason === "moved"
            ? "The login stays, so the slip also shows on My page."
            : "The login has ended, so the slip goes by email, or you print it."}
        </p>
      </div>
      {add && (
        <Dialog title={`${add.label}, last salary`} closeHref={here} closeButton={false}>
          <DialogForm action={add.action.bind(null, m.institutionId)} submit="Add" closeHref={here}>
            <input type="hidden" name="month" value={month} />
            <add.fields people={[{ id, name: m.fullName }]} />
          </DialogForm>
        </Dialog>
      )}
      {ready && dialog === "finalize" && (
        <Dialog title={`Finalize the last salary of ${m.fullName}?`} closeHref={here} closeButton={false}>
          <p className="mb-4 text-sm">
            <Money fils value={line.net} /> to pay. After this it never changes.
          </p>
          <DialogForm action={finalizeLastAction.bind(null, id)} submit="Finalize last salary" closeHref={here}>
            <input type="hidden" name="seen" value={seenIn([row])} />
          </DialogForm>
        </Dialog>
      )}
      {pays && run && !run.paidOn && dialog === "paid" && (
        <PaidDialog
          run={run}
          of={`the last salary of ${m.fullName}`}
          rows={[row]}
          institutionId={m.institutionId}
          closeHref={here}
        />
      )}
    </Page>
  );
}

function Part({ what, how, fils, children }: { what: string; how?: string; fils: number; children?: React.ReactNode }) {
  return (
    <li className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 py-2">
      <span>
        {what}
        {how && <span className="block text-xs text-muted-foreground">{how}</span>}
      </span>
      <span className="flex items-center gap-3">
        <Money fils bare value={fils} />
        {children}
      </span>
    </li>
  );
}
