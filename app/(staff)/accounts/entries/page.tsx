import { Cog } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { BooksHeader } from "@/components/books/BooksHeader";
import { DialogForm } from "@/components/books/DialogForm";
import { PaymentsTable } from "@/components/books/PaymentsTable";
import { Journal } from "@/components/books/Journal";
import { journalRows } from "@/lib/books/forms";
import { Dialog } from "@/components/Dialog";
import { ReloadOnChange } from "@/components/ReloadOnChange";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { DateText } from "@/components/ui/date-text";
import { EmptyList, EmptyState } from "@/components/ui/empty-state";
import { ExportMenu } from "@/components/ui/export-menu";
import { Field } from "@/components/ui/field";
import { FilterBar, filtersOn } from "@/components/ui/filter-bar";
import { Textarea } from "@/components/ui/input";
import { MOVED } from "@/components/ui/marks";
import { MetaList } from "@/components/ui/meta-list";
import { Money } from "@/components/ui/money";
import { Page } from "@/components/ui/page";
import { AddLink } from "@/components/ui/page-header";
import { Select } from "@/components/ui/select";
import { ROW_LINK, Table, type Column } from "@/components/ui/table";
import { reverseEntryAction } from "@/lib/actions/books";
import { requireUser } from "@/lib/auth";
import { may } from "@/lib/authz";
import { BY_RAIZ, entryLabel, mayReverse, putRight } from "@/lib/books/kinds";
import { TICKS } from "@/lib/books/reports";
import type { Waiting } from "@/lib/books/waiting";
import { today } from "@/lib/db/applications";
import { entriesList, entryFilters, type EntryRow } from "@/lib/db/books/entries";
import { booksScope } from "@/lib/db/books/scope";
import { settledPayments } from "@/lib/db/books/waiting";
import { db } from "@/lib/db/client";
import { formatDay, formatMonth } from "@/lib/format";
import { cn } from "cn";
import { parseEntryFilters } from "@/lib/validators/books";

/** The most rows the page draws: a month is far below it, and "All months" is for one supplier or account. */
const MOST = 500;

/** A3, Entries: everything in the books, newest first. A row opens to show both sides; one made by hand has Reverse. */
export default async function EntriesPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const user = await requireUser();
  const q = await searchParams;
  const scope = await booksScope(user, typeof q.institution === "string" ? q.institution : undefined);
  if (!scope) notFound();
  const { one } = scope;
  const f = parseEntryFilters(q, today());
  const month = f.month ?? "all";
  const [rows, offered] = await Promise.all([entriesList(db(), one.id, f, MOST), entryFilters(db(), one.id, today())]);

  const kept = new URLSearchParams({ institution: one.id, month });
  for (const k of ["category", "account", "who", "tick"] as const) if (f[k]) kept.set(k, f[k]);
  const href = (more: Record<string, string> = {}) =>
    `/accounts/entries?${new URLSearchParams([...kept, ...Object.entries(more)])}`;
  const mayUndo = (e: EntryRow) => mayReverse(e.kind) && (e.kind !== "adjustment" || may(user, "accounts.manage"));
  const opened = rows.find((e) => e.id === q.open);
  const covered = opened?.kind === "settle" ? await settledPayments(db(), opened.id) : [];
  const reversing = rows.find((e) => e.id === q.reverse && mayUndo(e) && !e.reversedOn);
  const back = href(opened && { open: opened.id });
  const label = (id?: string) => [...offered.categories, ...offered.accounts].find((o) => o.value === id)?.label;
  const applied = filtersOn([
    ["category", label(f.category)],
    ["account", label(f.account)],
    ["who", f.who],
    ["tick", f.tick && `VAT on the expense: ${TICKS[f.tick]}`],
  ]);
  const clearHref = `/accounts/entries?institution=${one.id}`;

  const columns: Column<EntryRow>[] = [
    { key: "date", header: "Date", phone: "day", type: "date", cell: (e) => <DateText value={e.date} /> },
    {
      key: "invoiceDate",
      header: "Bill / invoice date",
      phone: "hidden",
      type: "date",
      cell: (e) => e.invoiceDate && <DateText value={e.invoiceDate} />,
    },
    {
      key: "what",
      header: "What",
      phone: "title",
      cell: (e) => (
        <span className="inline-flex items-center gap-2 md:whitespace-nowrap">
          <Link
            href={href(e === opened ? {} : { open: e.id })}
            scroll={false}
            prefetch={false}
            aria-expanded={e === opened}
            className={ROW_LINK}
          >
            {entryLabel(e.kind)}
          </Link>
          {e.kind in BY_RAIZ && (
            <span title="Posted by Raiz" className="max-md:absolute">
              <Cog aria-hidden="true" className="size-4 text-subtle-foreground max-md:hidden" />
              <span className="sr-only">Posted by Raiz</span>
            </span>
          )}
          {e.late && <Badge role="warning">Late</Badge>}
        </span>
      ),
    },
    {
      key: "details",
      header: "Details",
      phone: "line",
      cell: (e) => (
        <div className="min-w-48">
          <MetaList>
            {e.details}
            {e.reverses && (
              <>
                reverses {entryLabel(e.reverses.kind)}, <DateText value={e.reverses.date} />
              </>
            )}
          </MetaList>
        </div>
      ),
    },
    { key: "amount", header: "Amount", phone: "end", type: "fils", cell: (e) => e.fils },
    {
      key: "actions",
      header: "",
      type: "actions",
      cell: (e) =>
        e.reversedOn ? (
          <Badge role="neutral">
            Reversed <DateText value={e.reversedOn} />
          </Badge>
        ) : mayUndo(e) ? (
          <Link
            href={href({ ...(opened && { open: opened.id }), reverse: e.id })}
            scroll={false}
            prefetch={false}
            className={cn(
              buttonVariants({ variant: "secondary", size: "sm" }),
              // a phone offers it once the entry is open
              e !== opened && "max-md:hidden",
            )}
            aria-label={`Reverse ${e.what}`}
          >
            Reverse
          </Link>
        ) : (
          // wraps, so the table fits from 1024 px, where it stops scrolling sideways
          <span
            className={cn(
              "inline-block whitespace-normal md:max-w-32 text-xs text-muted-foreground",
              e !== opened && "max-md:hidden",
            )}
          >
            {putRight(e.kind, e.cancelled) ?? "Super admin only"}
          </span>
        ),
    },
  ];

  const pick = (
    name: string,
    title: string,
    value: string | undefined,
    options: { value: string; label: string }[],
  ) => (
    <Field label={title}>
      <Select name={name} defaultValue={value ?? ""} className="w-auto max-w-56">
        <option value="">All</option>
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </Select>
    </Field>
  );

  return (
    <Page template="list">
      <BooksHeader
        title="Entries"
        {...scope}
        keep={{ month }}
        actions={
          one.goLive && (
            <>
              <ExportMenu href={`/api/books/entries/export?${kept}`} />
              <AddLink plus="phone" href={`/accounts/add?institution=${one.id}`}>
                Add
              </AddLink>
            </>
          )
        }
      />
      {one.goLive === null ? (
        <EmptyState>Accounts not started</EmptyState>
      ) : (
        <div className="grid gap-4">
          <ReloadOnChange>
            <FilterBar label="Entries" applied={applied} clearHref={clearHref}>
              <input type="hidden" name="institution" value={one.id} />
              <Field label="Month">
                <Select name="month" defaultValue={month} className="w-auto">
                  {offered.months.map((m) => (
                    <option key={m} value={m}>
                      {formatMonth(m)}
                    </option>
                  ))}
                  <option value="all">All months</option>
                </Select>
              </Field>
              {pick("category", "Category", f.category, offered.categories)}
              {pick("account", "Account", f.account, offered.accounts)}
              {pick(
                "who",
                "Person or supplier",
                f.who,
                offered.who.map((w) => ({ value: w, label: w })),
              )}
              {pick(
                "tick",
                "VAT on the expense",
                f.tick,
                Object.entries(TICKS).map(([value, label]) => ({ value, label })),
              )}
            </FilterBar>
          </ReloadOnChange>
          <Table
            label="Entries"
            testId="entries"
            showCount
            columns={columns}
            rows={rows}
            rowId={(e) => e.id}
            rowCurrent={(e) => e === opened}
            mark={(e) => MOVED[e.moved]}
            day={(e) => formatDay(e.date)}
            totals={
              f.tick && {
                what: "Total spent",
                amount: <Money value={rows.reduce((sum, e) => sum + e.spent, 0)} bare fils />,
              }
            }
            rowAfter={(e) =>
              e === opened && (
                <tr className="border-b border-border" data-testid="entry-open">
                  <td colSpan={columns.length} className="px-3 py-4">
                    <EntryDetail entry={e} covered={covered} institutionId={one.id} />
                  </td>
                </tr>
              )
            }
            empty={
              <EmptyList what="entries" none="Nothing in the books here." applied={applied} clearHref={clearHref} />
            }
          />
          {rows.length === MOST && (
            <p className="text-sm text-muted-foreground">
              These are the newest {MOST}. Choose a month, or use Export for all of them.
            </p>
          )}
        </div>
      )}
      {reversing && (
        <Dialog title="Reverse this entry?" closeHref={back} closeButton={false}>
          <div className="mb-4 text-sm" data-testid="reverse-facts">
            <MetaList>
              {reversing.what}
              <Money value={reversing.fils} fils />
              <DateText value={reversing.date} />
            </MetaList>
          </div>
          <DialogForm action={reverseEntryAction.bind(null, one.id)} submit="Reverse" closeHref={back}>
            <input type="hidden" name="entryId" value={reversing.id} />
            <Field label="Reason" htmlFor="reverse-reason" required>
              <Textarea id="reverse-reason" name="reason" required maxLength={300} rows={2} />
            </Field>
            <p className="text-sm text-muted-foreground">
              The opposite entry is added today; this one stays. Then add the right one.
            </p>
          </DialogForm>
        </Dialog>
      )}
    </Page>
  );
}

/** Both sides of an entry, the payments a settlement covered, the bill as it was typed, its photo, and who saved it when. */
function EntryDetail({
  entry: e,
  covered,
  institutionId,
}: {
  entry: EntryRow;
  covered: Waiting[];
  institutionId: string;
}) {
  return (
    <div className="grid gap-3">
      <Journal rows={journalRows(e)} />
      {covered.length > 0 && (
        <PaymentsTable
          testId="covered"
          rows={covered}
          totalLabel={`Total, ${covered.length} ${covered.length === 1 ? "payment" : "payments"}`}
        />
      )}
      {e.bill && (e.deductionReason || e.extraReason) && (
        <MetaList>
          <>
            Before VAT <Money value={e.bill.beforeVat} bare fils />
          </>
          {e.deductionReason && (
            <>
              Deduction <Money value={e.bill.deduction} bare fils />, {e.deductionReason}
            </>
          )}
          {e.extraReason && (
            <>
              Extra charges <Money value={e.bill.extra} bare fils />, {e.extraReason}
            </>
          )}
        </MetaList>
      )}
      {e.note && e.note !== e.what && <p className="text-sm">{e.note}</p>}
      <MetaList>
        {e.kind === "salary" && (
          <Link
            href={`/hr/salaries?${new URLSearchParams({ institution: institutionId, month: e.date.slice(0, 7) })}`}
            className={ROW_LINK}
          >
            Salary sheet
          </Link>
        )}
        {e.hasPhoto && (
          <a href={`/api/books/bill/${e.id}`} target="_blank" rel="noreferrer" className={ROW_LINK}>
            Attachment
          </a>
        )}
        {e.invoiceDate && (
          <>
            Bill / invoice date <DateText value={e.invoiceDate} />
          </>
        )}
        <>
          saved by {e.savedBy}, <DateText value={e.savedAt} />
        </>
      </MetaList>
    </div>
  );
}
