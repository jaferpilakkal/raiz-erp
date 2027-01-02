import Link from "next/link";
import { notFound } from "next/navigation";
import { BooksHeader } from "@/components/books/BooksHeader";
import { ChooseAccountDialog } from "@/components/books/ChooseAccountDialog";
import { DialogForm } from "@/components/books/DialogForm";
import { SettleForm } from "@/components/books/SettleForm";
import { Dialog } from "@/components/Dialog";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { DateText } from "@/components/ui/date-text";
import { EmptyState } from "@/components/ui/empty-state";
import { Field } from "@/components/ui/field";
import { Figure, Figures } from "@/components/ui/figures";
import { Textarea } from "@/components/ui/input";
import { MetaList } from "@/components/ui/meta-list";
import { Money } from "@/components/ui/money";
import { Page } from "@/components/ui/page";
import { Section } from "@/components/ui/section";
import { ROW_LINK, Table, type Column } from "@/components/ui/table";
import { saveItemNoteAction } from "@/lib/actions/books";
import { requireUser } from "@/lib/auth";
import { FORMS } from "@/lib/books/forms";
import { isLate, total, WAITING, WAITING_KEYS, type Waiting } from "@/lib/books/waiting";
import { today } from "@/lib/db/applications";
import { booksScope } from "@/lib/db/books/scope";
import { pendingOf, type ToCheck } from "@/lib/db/books/waiting";
import { db } from "@/lib/db/client";
import { matchWaiting, mayDecide } from "@/lib/db/online";

/** A5, Pending settlement: paid by the parent, not in the bank yet; settled here, or waiting in Unmatched. */
export default async function PendingPage({
  searchParams,
}: {
  searchParams: Promise<{ institution?: string; from?: string; sort?: string; choose?: string }>;
}) {
  const user = await requireUser();
  const q = await searchParams;
  const scope = await booksScope(user, q.institution);
  if (!scope) notFound();
  const { one } = scope;
  if (one.goLive === null)
    return (
      <Page template="list">
        <BooksHeader title="Pending settlement" {...scope} />
        <EmptyState>Accounts not started</EmptyState>
      </Page>
    );
  const { waiting, toCheck, into, places } = await pendingOf(db(), one.id);
  const unplaced = mayDecide(user) ? (await matchWaiting(one.id)).length : 0;
  const sorting = toCheck.find((t) => t.item === q.sort);
  const choosing = toCheck.find((t) => t.receipt && t.item === q.choose);
  const href = (more: Record<string, string> = {}) =>
    `/accounts/pending?${new URLSearchParams({ institution: one.id, ...more })}`;
  const add = (form: string, money: string) =>
    `/accounts/add?${new URLSearchParams({ institution: one.id, form, money })}`;

  const checkColumns: Column<ToCheck>[] = [
    { key: "day", header: "Since", phone: "line", type: "date", cell: (t) => <DateText value={t.day} /> },
    {
      key: "what",
      header: "What",
      phone: "title",
      cell: (t) => (
        <MetaList>
          {t.what}
          {t.note ?? "No note"}
        </MetaList>
      ),
    },
    { key: "amount", header: "Amount", phone: "end", type: "fils", cell: (t) => Math.abs(t.fils) },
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
          aria-label={`Resolve ${t.what}`}
        >
          Resolve
        </Link>
      ),
    },
  ];

  const figure = (label: string, of: Waiting[]) => (
    <Figure
      key={label}
      label={label}
      status={of.some((w) => w.fils > 0 && isLate(w, today())) && <Badge role="danger">Late</Badge>}
      value={<Money value={total(of)} fils />}
    >
      <p className="text-xs text-muted-foreground">
        {of.length} {of.length === 1 ? "payment" : "payments"}
      </p>
    </Figure>
  );

  return (
    <Page template="list">
      <BooksHeader title="Pending settlement" {...scope} />
      <div className="grid gap-8 max-md:gap-6">
        <Figures testId="totals">
          {WAITING_KEYS.map((key) =>
            figure(
              WAITING[key].label,
              waiting.filter((w) => w.key === key),
            ),
          )}
          {figure("Total pending", waiting)}
        </Figures>
        <div id="settle" className="scroll-mt-[calc(var(--bar)+1rem)]">
          <SettleForm
            key={`${one.id} ${q.from ?? ""}`}
            institutionId={one.id}
            today={today()}
            waiting={waiting}
            into={into}
            from={into.some((o) => o.value === q.from) ? q.from : undefined}
          />
        </div>
        {unplaced > 0 && (
          <p className="text-sm">
            <Link href="/fee-collection/payments?tab=match" className={ROW_LINK}>
              Payments to match
            </Link>{" "}
            ({unplaced})
          </p>
        )}
        {toCheck.length > 0 && (
          <Section title="Unmatched">
            <Table
              label="Unmatched"
              testId="to-check"
              columns={checkColumns}
              rows={toCheck}
              rowId={(t) => t.item}
              empty={null}
            />
          </Section>
        )}
      </div>
      {sorting && (
        <Dialog title="Resolve" closeHref={href()} closeButton={false}>
          <div className="mb-4 grid gap-3 text-sm">
            <MetaList>
              {sorting.what}
              <Money value={Math.abs(sorting.fils)} fils />
              <DateText value={sorting.day} />
            </MetaList>
            {sorting.receipt ? (
              <Link href={href({ choose: sorting.item })} scroll={false} className={ROW_LINK}>
                Choose account
              </Link>
            ) : sorting.fils < 0 ? (
              <>
                <Link href={`${href({ from: sorting.item })}#settle`} className={ROW_LINK}>
                  Settle payments
                </Link>
                <Link href={add("other_income", sorting.item)} className={ROW_LINK}>
                  {FORMS.other_income.label}
                </Link>
              </>
            ) : (
              <>
                <Link href={add("transfer", sorting.item)} className={ROW_LINK}>
                  {FORMS.transfer.label}
                </Link>
                <Link href={add("expense", sorting.item)} className={ROW_LINK}>
                  {FORMS.expense.label}
                </Link>
              </>
            )}
          </div>
          <DialogForm action={saveItemNoteAction.bind(null, one.id)} submit="Save note" closeHref={href()}>
            <input type="hidden" name="item" value={sorting.item} />
            <Field label="Note" htmlFor="check-note" required>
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
      {choosing && (
        <ChooseAccountDialog
          institutionId={one.id}
          item={choosing.item}
          no={choosing.what}
          places={places}
          closeHref={href()}
        />
      )}
    </Page>
  );
}
