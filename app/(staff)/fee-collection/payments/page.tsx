import { Page } from "@/components/ui/page";
import { PageHeader } from "@/components/ui/page-header";
import { notFound } from "next/navigation";
import { DateField } from "@/components/ui/date-field";
import { Select } from "@/components/ui/select";
import { ReloadOnChange } from "@/components/ReloadOnChange";
import { Field } from "@/components/ui/field";
import { FilterBar, filtersOn } from "@/components/ui/filter-bar";
import { ROW_LINK, Table, type Column } from "@/components/ui/table";
import Link from "next/link";
import type { ReactNode } from "react";
import { Badge } from "@/components/ui/badge";
import { DateText } from "@/components/ui/date-text";
import { Empty } from "@/components/ui/empty";
import { CANCELLED, MOVED } from "@/components/ui/marks";
import { MetaList } from "@/components/ui/meta-list";
import { Money } from "@/components/ui/money";
import { EmptyState } from "@/components/ui/empty-state";
import { requireUser } from "@/lib/auth";
import { visibleInstitutions } from "@/lib/auth/profile";
import { may } from "@/lib/authz";
import { today } from "@/lib/db/applications";
import { MODE_LABEL, type LogRow, PAYMENT_MODES, paymentsLog, termsLabel } from "@/lib/db/payments";
import { formatClass, formatDay } from "@/lib/format";
import { parsePaymentsFilters } from "@/lib/validators/payments";
import { ScrollBox } from "@/components/ui/scroll-box";
import { ExportMenu } from "@/components/ui/export-menu";
import { SettleFlagDialog } from "@/components/books/SettleFlagDialog";
import { Alert } from "@/components/ui/alert";
import { openFlags } from "@/lib/db/books/day";
import { countToMatch, mayDecide } from "@/lib/db/online";
import { Tabs } from "@/components/ui/tabs";
import { ToMatchView } from "./ToMatchView";

/** Fee collection › Payments log (F6): From, To, Method (the `mode` parameter), Taken by as URL parameters, received by method, refunds and net, the table, Export (CSV, Excel, PDF). */
export default async function PaymentsLogPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const user = await requireUser();
  if (!may(user, "payment.log")) notFound();
  const sp = await searchParams;
  // "Payments to match" (P12), for whoever may decide them
  const waiting = mayDecide(user) ? await countToMatch(user) : null;
  const tabs = waiting !== null && (
    <Tabs
      label="Payments"
      items={[
        { href: "/fee-collection/payments", label: "All", current: sp.tab !== "match" },
        {
          href: "/fee-collection/payments?tab=match",
          label: "Payments to match",
          count: waiting,
          current: sp.tab === "match",
        },
      ]}
    />
  );
  if (tabs && sp.tab === "match")
    return <ToMatchView user={user} tabs={tabs} decide={typeof sp.decide === "string" ? sp.decide : undefined} />;
  const f = parsePaymentsFilters(sp, today());
  const [{ rows, totals, takers }, flags] = await Promise.all([paymentsLog(user, f), openFlags(user)]);
  const qs = new URLSearchParams({ from: f.from, to: f.to });
  if (f.mode) qs.set("mode", f.mode);
  if (f.takenBy) qs.set("by", f.takenBy);
  // opened from the dashboard with one institution chosen: the log, its totals and its export stay with it
  const narrowed =
    f.institutionId && (await visibleInstitutions(user, "payment.log")).find((i) => i.id === f.institutionId)?.name;
  if (f.institutionId) qs.set("institution", f.institutionId);
  const settling = flags.find((x) => x.id === sp.settle);
  const applied = filtersOn([
    ["institution", f.institutionId && (narrowed ?? "One institution")],
    ["mode", f.mode && MODE_LABEL[f.mode]],
    ["by", f.takenBy && (takers.find((t) => t.id === f.takenBy)?.name ?? "Taken by")],
  ]);
  // A cancelled receipt and the cancellation entry are muted, not struck through: the amount stays readable
  const mute = (r: LogRow, node: ReactNode) =>
    r.cancelled || r.kind === "cancellation" ? (
      <span className="text-muted-foreground" data-cancelled={r.cancelled || undefined}>
        {node}
      </span>
    ) : (
      node
    );
  const nowrap = (r: LogRow, node: ReactNode) => mute(r, <span className="whitespace-nowrap">{node}</span>);
  // Adm. no. and grade sit under the name; a long name wraps within 16 rem and a long staff name is cut with its full name on hover, so the table fits its box at 1440 px
  const columns: Column<LogRow>[] = [
    { key: "date", header: "Date", phone: "day", type: "date", cell: (r) => mute(r, <DateText value={r.date} />) },
    { key: "no", header: "Receipt no.", phone: "line", cell: (r) => nowrap(r, r.no) },
    {
      key: "student",
      header: "Student",
      phone: "title",
      // muted like `mute`, on the div itself: a list may not sit inside a span
      cell: (r) => (
        <div
          className={`max-w-[16rem] md:[&_ul]:flex-nowrap ${r.cancelled || r.kind === "cancellation" ? "text-muted-foreground" : ""}`}
          data-cancelled={r.cancelled || undefined}
        >
          <Link href={`/fee-collection/${r.enrolmentId}`} prefetch={false} className={`block ${ROW_LINK}`}>
            {r.studentName}
          </Link>
          <MetaList>
            {r.admissionNo}
            {formatClass(r.grade)}
          </MetaList>
        </div>
      ),
    },
    {
      key: "for",
      header: "For",
      phone: "line",
      cell: (r) => (r.terms.length ? nowrap(r, termsLabel(r.terms)) : <Empty />),
    },
    { key: "mode", header: "Method", phone: "line", cell: (r) => nowrap(r, MODE_LABEL[r.mode]) },
    {
      key: "ref",
      header: "Reference",
      phone: "hidden", // the payment's own line on the student's page has it
      cell: (r) => {
        const ref = r.kind !== "cancellation" ? r.reference : null;
        return mute(
          r,
          ref ? (
            <span className="block max-w-16 truncate" title={ref}>
              {ref}
            </span>
          ) : (
            <Empty />
          ),
        );
      },
    },
    {
      key: "status",
      header: "Status",
      phone: "pill",
      type: "status",
      cell: (r) => {
        // a cancelled receipt shows the badge; the reason is its title on hover, and read out
        const note = r.note?.replace(/^Cancelled \u00b7 /, "");
        return note ? (
          <span title={`Cancelled ${note}`}>
            <Badge role="neutral">Cancelled</Badge>
            <span className="sr-only">{note}</span>
          </span>
        ) : (
          <Empty />
        );
      },
    },
    {
      key: "amount",
      header: "Amount",
      phone: "end",
      type: "money",
      cell: (r) =>
        r.amount !== null && r.amount < 0 ? (
          <>
            −<Money value={Math.abs(r.amount)} bare />
          </>
        ) : (
          r.amount
        ),
    },
    {
      key: "by",
      header: "Taken by",
      phone: "hidden",
      cell: (r) =>
        mute(
          r,
          <span className="block max-w-40 truncate" title={r.takenBy}>
            {r.takenBy}
          </span>,
        ),
    },
  ];

  return (
    <Page template="list" className="grid gap-4">
      <PageHeader
        title="Payments"
        count={rows.length}
        actions={<ExportMenu href={`/api/fee-collection/payments/export?${qs}`} />}
      />
      {tabs}
      {flags.length > 0 && (
        <Alert tone="warning" testId="flags">
          <p className="font-semibold">Flagged at the day close: to settle</p>
          <ul className="mt-2 grid gap-1">
            {flags.map((x) => (
              <li key={x.id}>
                {x.no}, <DateText value={x.day} />, {x.collector}: {x.note}{" "}
                <Link
                  href={`/fee-collection/payments?${qs}&settle=${x.id}`}
                  scroll={false}
                  prefetch={false}
                  className={ROW_LINK}
                  aria-label={`Settle the flag on ${x.no}`}
                >
                  Settle
                </Link>
              </li>
            ))}
          </ul>
        </Alert>
      )}
      <ReloadOnChange>
        <FilterBar label="Payments" applied={applied} clearHref="/fee-collection/payments">
          {f.institutionId && <input type="hidden" name="institution" value={f.institutionId} />}
          <Field label="From">
            <DateField className="w-auto" name="from" defaultValue={f.from} max={f.to} />
          </Field>
          <Field label="To">
            <DateField className="w-auto" name="to" defaultValue={f.to} min={f.from} />
          </Field>
          <Field label="Method">
            <Select className="w-auto" name="mode" defaultValue={f.mode ?? ""}>
              <option value="">All</option>
              {PAYMENT_MODES.map((m) => (
                <option key={m} value={m}>
                  {MODE_LABEL[m]}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Taken by">
            <Select className="w-auto" name="by" defaultValue={f.takenBy ?? ""}>
              <option value="">All</option>
              {takers.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </Select>
          </Field>
        </FilterBar>
      </ReloadOnChange>

      <dl
        className="flex flex-wrap items-baseline gap-x-8 gap-y-2 max-md:grid max-md:grid-cols-2 max-md:gap-4"
        data-surface=""
        data-testid="payments-totals"
      >
        {PAYMENT_MODES.filter((m) => m !== "cheque" || totals.byMode[m]).map((m) => (
          <div key={m}>
            <dt className="text-xs text-muted-foreground">{MODE_LABEL[m]}</dt>
            <dd className="font-semibold">
              <Money value={totals.byMode[m]} />
            </dd>
          </div>
        ))}
        <div>
          <dt className="text-xs text-muted-foreground">Refunds</dt>
          <dd className="font-semibold">
            <Money value={0 - totals.refunds} />
          </dd>
        </div>
        <div className="max-md:order-first max-md:col-span-2">
          <dt className="text-xs text-muted-foreground">Net</dt>
          <dd className="text-xl font-semibold" data-testid="payments-net">
            <Money value={totals.net} />
          </dd>
        </div>
      </dl>

      <ScrollBox className="min-w-0 overflow-x-auto" data-testid="payments-log">
        <Table
          showCount
          label="Payments"
          columns={columns}
          rows={rows}
          rowId={(r) => r.key}
          mark={(r) =>
            r.cancelled || r.kind === "cancellation" ? CANCELLED : MOVED[r.kind === "refund" ? "out" : "in"]
          }
          day={(r) => formatDay(r.date)}
          empty={<EmptyState centered>Nothing in this period.</EmptyState>}
        />
      </ScrollBox>
      {settling && <SettleFlagDialog flag={settling} closeHref={`/fee-collection/payments?${qs}`} />}
    </Page>
  );
}
