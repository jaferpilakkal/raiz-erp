import { Check, X } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { BooksHeader } from "@/components/books/BooksHeader";
import { DialogForm } from "@/components/books/DialogForm";
import { MatchForm } from "@/components/books/MatchForm";
import { Dialog } from "@/components/Dialog";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { DateField } from "@/components/ui/date-field";
import { DateText } from "@/components/ui/date-text";
import { EmptyState } from "@/components/ui/empty-state";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Page } from "@/components/ui/page";
import { Section } from "@/components/ui/section";
import { Select } from "@/components/ui/select";
import { ROW_LINK } from "@/components/ui/table";
import { addBankLineAction, closeMonthAction } from "@/lib/actions/books";
import { requireUser } from "@/lib/auth";
import { monthEnd, nextMonth } from "@/lib/books/dates";
import { today } from "@/lib/db/applications";
import { banksOf, matchOf, monthToClose, type Bank } from "@/lib/db/books/month";
import { booksScope } from "@/lib/db/books/scope";
import { db } from "@/lib/db/client";
import { formatMonth, formatYearStart, MONTH_NAMES } from "@/lib/format";
import { parseMatchQuery } from "@/lib/validators/books";

const TITLE = "Bank match & month close";

/** The months an account's match is there for: those matched, and the next once it has begun. */
function monthsOf(bank: Bank, goLive: string): string[] {
  const now = today().slice(0, 7);
  const months: string[] = [];
  const last = bank.next && bank.next <= now ? bank.next : bank.matchedTo;
  if (last) for (let m = goLive.slice(0, 7); m <= last; m = nextMonth(m)) months.unshift(m);
  return months;
}

/** A8, Bank match & month close: a bank account against its statement, then the month closed for good. */
export default async function MonthClosePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const user = await requireUser();
  const q = await searchParams;
  const scope = await booksScope(user, typeof q.institution === "string" ? q.institution : undefined);
  if (!scope) notFound();
  const { one } = scope;
  if (one.goLive === null || one.goLive > today())
    return (
      <Page template="list">
        <BooksHeader title={TITLE} {...scope} />
        <EmptyState>
          {one.goLive ? (
            <>
              Accounts starts here on <DateText value={one.goLive} />.
            </>
          ) : (
            <>Accounts has not started here yet. The super admin starts it in Setup &amp; categories.</>
          )}
        </EmptyState>
      </Page>
    );

  const asked = parseMatchQuery(q);
  const [banks, close] = await Promise.all([
    banksOf(db(), one.id).then((all) => all.filter((b) => b.next || b.matchedTo)),
    monthToClose(db(), one.id, one.goLive, today()),
  ]);
  const bank = banks.find((b) => b.id === asked.account) ?? banks.at(0);
  const months = bank ? monthsOf(bank, one.goLive) : [];
  const month = months.find((m) => m === asked.month) ?? months.at(0);
  const match = bank && month ? await matchOf(db(), one.id, bank.id, month) : null;
  const at = (more: Record<string, string> = {}) =>
    `/accounts/month-close?${new URLSearchParams({ institution: one.id, ...(bank && { account: bank.id }), ...(month && { month }), ...more })}`;
  const closing = formatMonth(close.month);
  const checks = close.salaries === "none" ? "three" : "four";

  return (
    <Page template="list">
      <BooksHeader
        title={TITLE}
        {...scope}
        pick={
          bank && (
            <>
              <Field label="Bank account">
                <Select name="account" defaultValue={bank.id} className="w-auto max-w-72">
                  {banks.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name}
                    </option>
                  ))}
                </Select>
              </Field>
              {month && (
                <Field label="Month">
                  <Select key={bank.id} name="month" defaultValue={month} className="w-auto">
                    {months.map((m) => (
                      <option key={m} value={m}>
                        {formatMonth(m)}
                      </option>
                    ))}
                  </Select>
                </Field>
              )}
            </>
          )
        }
      />
      <div className="grid gap-8">
        <Section
          title="Bank match"
          actions={
            match && (
              <Badge role={match.finished ? "success" : "warning"} testId="match-state">
                {match.finished ? "Matched" : "Open"}
              </Badge>
            )
          }
        >
          {bank && month && match ? (
            <div className="grid gap-4">
              {match.finished && (
                <p className="text-sm text-muted-foreground">
                  Matched by {match.finished.by}, <DateText value={match.finished.at} />
                </p>
              )}
              <MatchForm
                key={`${bank.id} ${month}`}
                institutionId={one.id}
                account={bank}
                month={month}
                carried={match.carried}
                lines={match.lines}
                finished={match.finished && { statement: match.finished.statement }}
                addHref={at({ add: "1" })}
              />
              {!match.finished && (
                <p className="text-sm text-muted-foreground">
                  A line the statement does not show yet stays unticked and moves to next month&apos;s match.
                </p>
              )}
            </div>
          ) : (
            <EmptyState>Nothing is in a bank account yet.</EmptyState>
          )}
        </Section>

        <Section title={`Close ${closing}`}>
          <div className="grid justify-items-start gap-4 text-sm" data-testid="month-checks">
            <ul className="grid gap-2">
              <Done done={close.days.closed === close.days.of}>
                Every day is closed ({close.days.closed} of {close.days.of})
                {close.openDay && (
                  <Link
                    href={`/accounts/day-close?${new URLSearchParams({ institution: one.id, day: close.openDay })}`}
                    className={ROW_LINK}
                  >
                    Close <DateText value={close.openDay} />
                  </Link>
                )}
              </Done>
              <Done done={!close.toCheck}>
                Nothing in To check without a note
                {!!close.toCheck && (
                  <Link
                    href={`/accounts/on-its-way?${new URLSearchParams({ institution: one.id })}`}
                    className={ROW_LINK}
                  >
                    {close.toCheck} to look at
                  </Link>
                )}
              </Done>
              <Done done={!close.unmatched.length}>
                Every bank account is matched
                {close.unmatched.map((b) => (
                  <Link
                    key={b.id}
                    href={`/accounts/month-close?${new URLSearchParams({ institution: one.id, account: b.id })}`}
                    className={ROW_LINK}
                  >
                    {b.name}
                  </Link>
                ))}
              </Done>
              {close.salaries !== "none" && (
                <Done done={close.salaries === "done"}>HR has finalized the salaries of {closing}</Done>
              )}
            </ul>
            {close.ready ? (
              <Link href={at({ close: close.month })} scroll={false} prefetch={false} className={buttonVariants()}>
                Close {closing}
              </Link>
            ) : (
              <p className="text-muted-foreground">
                {close.over ? (
                  `The month can be closed once all ${checks} are done.`
                ) : (
                  <>
                    The month can be closed from <DateText value={monthEnd(close.month)} />, once all {checks} are done.
                  </>
                )}{" "}
                Card, Nomod or cheque money still waiting does not stop it.
              </p>
            )}
          </div>
        </Section>

        <Section title="Year end">
          <p className="text-sm text-muted-foreground">
            The year runs from {formatYearStart(one.yearMonth)} to the end of {MONTH_NAMES[(one.yearMonth + 10) % 12]}{" "}
            here, as set in Setup. On {formatYearStart(one.yearMonth)} the year&apos;s profit moves to &quot;Profit kept
            from earlier years&quot; by itself: there is nothing to press.
          </p>
        </Section>
      </div>

      {q.add && bank && month && match && !match.finished && (
        <Dialog title="Add bank charge or interest" closeHref={at()} closeButton={false}>
          <DialogForm action={addBankLineAction.bind(null, one.id)} submit="Add and tick" closeHref={at()}>
            <input type="hidden" name="account" value={bank.id} />
            <input type="hidden" name="month" value={month} />
            <Field label="What" required>
              <Select name="kind" defaultValue="bank_charge">
                <option value="bank_charge">Bank charge</option>
                <option value="bank_interest">Bank interest</option>
              </Select>
            </Field>
            <Field label="Date" required>
              <DateField
                name="date"
                defaultValue={monthEnd(month) < today() ? monthEnd(month) : today()}
                min={`${month}-01` > one.goLive ? `${month}-01` : one.goLive}
                max={monthEnd(month) < today() ? monthEnd(month) : today()}
                required
              />
            </Field>
            <Field label="Amount (AED)" required>
              <Input name="amount" inputMode="decimal" autoComplete="off" required className="tabular-nums" />
            </Field>
          </DialogForm>
        </Dialog>
      )}
      {q.close === close.month && close.ready && (
        <Dialog title={`Close ${closing}?`} closeHref={at()} closeButton={false}>
          <DialogForm action={closeMonthAction.bind(null, one.id)} submit={`Close ${closing}`} closeHref={at()}>
            <input type="hidden" name="month" value={close.month} />
            <p className="text-sm">
              Nothing dated in {closing} can be added after this, and the month is never opened again. A mistake found
              later is put right with an entry in an open month.
            </p>
          </DialogForm>
        </Dialog>
      )}
    </Page>
  );
}

const Done = ({ done, children }: { done: boolean; children: ReactNode }) => {
  const Icon = done ? Check : X;
  return (
    <li className="flex flex-wrap items-center gap-x-2 gap-y-1">
      <Icon
        aria-hidden="true"
        className={`size-4 shrink-0 ${done ? "text-status-success-text" : "text-status-danger-text"}`}
      />
      <span className="sr-only">{done ? "Done:" : "Not yet:"}</span>
      {children}
    </li>
  );
};
