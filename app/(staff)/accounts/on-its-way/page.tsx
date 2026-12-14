import Link from "next/link";
import { notFound } from "next/navigation";
import { BooksHeader } from "@/components/books/BooksHeader";
import { DialogForm } from "@/components/books/DialogForm";
import { Figure } from "@/components/books/Figure";
import { SettleForm } from "@/components/books/SettleForm";
import { Dialog } from "@/components/Dialog";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { DateText } from "@/components/ui/date-text";
import { EmptyState } from "@/components/ui/empty-state";
import { Field } from "@/components/ui/field";
import { Textarea } from "@/components/ui/input";
import { MetaList } from "@/components/ui/meta-list";
import { Money } from "@/components/ui/money";
import { Page } from "@/components/ui/page";
import { Section } from "@/components/ui/section";
import { ROW_LINK, Table, type Column } from "@/components/ui/table";
import { saveItemNoteAction } from "@/lib/actions/books";
import { requireUser } from "@/lib/auth";
import { byDay, oldest, WAITING, WAITING_KEYS } from "@/lib/books/waiting";
import { today } from "@/lib/db/applications";
import { booksScope } from "@/lib/db/books/scope";
import { onItsWay, type ToCheck } from "@/lib/db/books/waiting";
import { db } from "@/lib/db/client";

const days = (n: number) => `${n} day${n === 1 ? "" : "s"}`;

/** A5, Money on its way: paid by the parent, not in the bank yet; a payout is settled here, or waits in To check. */
export default async function OnItsWayPage({
  searchParams,
}: {
  searchParams: Promise<{ institution?: string; from?: string; sort?: string }>;
}) {
  const user = await requireUser();
  const q = await searchParams;
  const scope = await booksScope(user, q.institution);
  if (!scope) notFound();
  const { one } = scope;
  if (one.goLive === null)
    return (
      <Page template="list">
        <BooksHeader title="Money on its way" {...scope} />
        <EmptyState>Accounts has not started here yet. The super admin starts it in Setup &amp; categories.</EmptyState>
      </Page>
    );
  const { waiting, toCheck, into, names } = await onItsWay(db(), one.id);
  const rows = byDay(waiting, today());
  const sorting = toCheck.find((t) => t.item === q.sort);
  const href = (more: Record<string, string> = {}) =>
    `/accounts/on-its-way?${new URLSearchParams({ institution: one.id, ...more })}`;
  const add = (form: string) => `/accounts/add?${new URLSearchParams({ institution: one.id, form })}`;

  const columns: Column<(typeof rows)[number]>[] = [
    { key: "day", header: "Paid on", type: "date", cell: (r) => <DateText value={r.day} /> },
    { key: "kind", header: "Kind", cell: (r) => WAITING[r.key].label },
    { key: "receipts", header: "Receipts", cell: (r) => r.receipts },
    { key: "amount", header: "Amount", type: "fils", cell: (r) => r.fils },
    {
      key: "waiting",
      header: "Waiting",
      cell: (r) =>
        r.key === "cheque_waiting" ? (
          "until it clears"
        ) : r.late ? (
          <Badge role="danger">{days(r.days)}</Badge>
        ) : (
          days(r.days)
        ),
    },
  ];
  const checkColumns: Column<ToCheck>[] = [
    { key: "day", header: "Since", type: "date", cell: (t) => <DateText value={t.day} /> },
    {
      key: "what",
      header: "What",
      cell: (t) => (
        <MetaList>
          {t.what}
          {t.note ?? "no note yet"}
        </MetaList>
      ),
    },
    { key: "amount", header: "Amount", type: "fils", cell: (t) => Math.abs(t.fils) },
    {
      key: "actions",
      header: "",
      type: "actions",
      cell: (t) => (
        <Link
          href={href({ sort: t.item })}
          scroll={false}
          prefetch={false}
          className={buttonVariants({ variant: "secondary", size: "sm" })}
          aria-label={`Sort out ${t.what}`}
        >
          Sort out
        </Link>
      ),
    },
  ];

  return (
    <Page template="list">
      <BooksHeader
        title="Money on its way"
        {...scope}
        actions={
          <a href="#settle" className={buttonVariants()}>
            Settle a payout
          </a>
        }
      />
      <div className="grid gap-8">
        <div className="grid gap-4 sm:grid-cols-3" data-testid="totals">
          {WAITING_KEYS.map((key) => {
            const t = oldest(
              waiting.filter((w) => w.key === key),
              today(),
            );
            return (
              <Figure
                key={key}
                label={names[key]!}
                fils={t.fils}
                note={
                  t.days !== null && (
                    <span className={t.late ? "font-semibold text-destructive" : undefined}>oldest {days(t.days)}</span>
                  )
                }
              />
            );
          })}
        </div>
        <Table
          label="Money on its way"
          testId="waiting"
          columns={columns}
          rows={rows}
          rowId={(r) => r.id}
          empty={<EmptyState centered>Nothing is on its way: every payment has reached the bank.</EmptyState>}
        />
        <div id="settle" className="scroll-mt-20">
          <Section title="Settle a payout">
            <SettleForm
              key={`${one.id} ${q.from ?? ""}`}
              institutionId={one.id}
              today={today()}
              waiting={waiting}
              into={into}
              names={names}
              from={into.some((o) => o.value === q.from) ? q.from : undefined}
            />
          </Section>
        </div>
        <Section title="To check">
          <div className="grid gap-3">
            <p className="max-w-prose text-sm text-muted-foreground">
              A payout that matches no payment, a chargeback, money the provider holds back, or money sent by the other
              institution. It stays here until it is sorted.
            </p>
            <Table
              label="To check"
              testId="to-check"
              columns={checkColumns}
              rows={toCheck}
              rowId={(t) => t.item}
              empty={<EmptyState centered>Nothing to check.</EmptyState>}
            />
          </div>
        </Section>
      </div>
      {sorting && (
        <Dialog title="Sort out" closeHref={href()} closeButton={false}>
          <div className="mb-4 grid gap-3 text-sm">
            <MetaList>
              {sorting.what}
              <Money value={Math.abs(sorting.fils)} fils />
              <DateText value={sorting.day} />
            </MetaList>
            {sorting.fils < 0 ? (
              <>
                <p>
                  <Link href={`${href({ from: sorting.item })}#settle`} className={ROW_LINK}>
                    Settle payments with it
                  </Link>
                  , if it was a payout after all.
                </p>
                <p>
                  <Link href={add("other_income")} className={ROW_LINK}>
                    Add it as other income
                  </Link>
                  , if it is the school&apos;s: choose this amount under Received into.
                </p>
              </>
            ) : (
              <>
                <p>
                  <Link href={add("transfer")} className={ROW_LINK}>
                    Transfer it
                  </Link>{" "}
                  to the account it reached: choose this amount under From.
                </p>
                <p>
                  <Link href={add("expense")} className={ROW_LINK}>
                    Add it as an expense
                  </Link>
                  , if it is lost or was spent: choose this amount under Paid from.
                </p>
              </>
            )}
          </div>
          <DialogForm action={saveItemNoteAction.bind(null, one.id)} submit="Save note" closeHref={href()}>
            <input type="hidden" name="item" value={sorting.item} />
            <Field label="What is known so far" htmlFor="check-note" required>
              <Textarea
                id="check-note"
                name="note"
                defaultValue={sorting.note ?? ""}
                required
                maxLength={300}
                rows={2}
              />
            </Field>
          </DialogForm>
        </Dialog>
      )}
    </Page>
  );
}
