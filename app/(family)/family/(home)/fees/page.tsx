import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { NotPaid } from "@/components/family/pay";
import { PayChoice } from "@/components/family/PayChoice";
import { PARENT_LINK } from "@/components/family/parts";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/empty-state";
import { Figure, Figures, OwedTile } from "@/components/ui/figures";
import { CANCELLED, MOVED } from "@/components/ui/marks";
import { Money } from "@/components/ui/money";
import { Section } from "@/components/ui/section";
import type { Role } from "@/components/ui/status-roles";
import { Table } from "@/components/ui/table";
import { requireFamily } from "@/lib/auth/family";
import { today } from "@/lib/db/applications";
import { childFees, familyFees } from "@/lib/db/family/fees";
import { paysOnline } from "@/lib/db/online";
import { formatDate, formatGrade, formatLongDate, formatMonthName, formatYear, MONTH_NAMES } from "@/lib/format";

export const metadata: Metadata = { title: "Fees | Raiz" };

type Fees = Awaited<ReturnType<typeof familyFees>>;
type Child = NonNullable<Awaited<ReturnType<typeof childFees>>>;
type Payment = Fees["payments"][number];

const months = (t: Fees["tables"][number]) => `${formatMonthName(t.startDate)} to ${formatMonthName(t.endDate)}`;

const STATUS_ROLES: Record<string, Role> = { Paid: "success", Pending: "warning", Later: "neutral", "—": "neutral" };

/** A money document, saved: each serve is recorded, and every one after the first says COPY. */
function DocumentLink({ id, label, children }: { id: string; label: string; children: string }) {
  return (
    <a href={`/api/family/documents/${id}?via=download`} aria-label={label} className={PARENT_LINK}>
      {children}
    </a>
  );
}

/** The receipt's number to open; a refund's letter and credit note; a cancelled one says so. */
function Receipt({ p }: { p: Payment }) {
  return (
    <span className="flex flex-wrap items-center gap-x-3">
      {p.refund ? (
        <span>Refund</span>
      ) : p.receiptId ? (
        <DocumentLink id={p.receiptId} label={`Download receipt ${p.no}`}>
          {p.no}
        </DocumentLink>
      ) : (
        <span className="whitespace-nowrap">{p.no}</span>
      )}
      {p.cancelled && <Badge role="danger">Cancelled</Badge>}
      {p.letterId && (
        <DocumentLink id={p.letterId} label={`Download the refund letter of ${p.no}`}>
          Refund letter
        </DocumentLink>
      )}
      {p.creditNoteId && (
        <DocumentLink id={p.creditNoteId} label={`Download the credit note of ${p.no}`}>
          Credit note
        </DocumentLink>
      )}
    </span>
  );
}

function ChildTerms({ child }: { child: Child }) {
  return (
    <section id="child-terms" data-testid="child-terms" className="grid scroll-mt-[calc(var(--bar)+1rem)] gap-4">
      <Section title={`${child.name}, by term, ${formatYear(child.yearLabel)}`}>
        <Table
          label={`${child.name}, by term, ${formatYear(child.yearLabel)}`}
          rows={child.terms}
          rowId={(t) => String(t.n)}
          empty={null}
          columns={[
            {
              key: "term",
              header: "Term",
              cell: (t) => (
                <span className="grid">
                  <span className="whitespace-nowrap">Term {t.n}</span>
                  <span className="text-xs text-muted-foreground">{t.months}</span>
                </span>
              ),
            },
            {
              key: "total",
              header: "Total",
              phone: "tile",
              type: "numeric",
              cell: (t) => <Money value={t.total} bare />,
            },
            { key: "paid", header: "Paid", phone: "tile", type: "numeric", cell: (t) => <Money value={t.paid} bare /> },
            { key: "left", header: "Left", phone: "tile", type: "numeric", cell: (t) => <Money value={t.left} bare /> },
            {
              key: "status",
              header: "Status",
              type: "status",
              cell: (t) => <Badge role={STATUS_ROLES[t.status] ?? "info"}>{t.status}</Badge>,
            },
          ]}
        />
      </Section>
      {child.lines.length > 0 && (
        <Section title={`Fees of ${formatYear(child.yearLabel)}`}>
          <dl className="grid divide-y divide-border text-sm max-md:divide-y-0" data-testid="child-fee-lines">
            {child.lines.map((l, i) => (
              <div key={i} className="flex justify-between gap-4 py-2">
                <dt>{l.label}</dt>
                <dd className="text-right tabular-nums">{l.value}</dd>
              </div>
            ))}
          </dl>
        </Section>
      )}
    </section>
  );
}

/** P4: what is owed, a table for each institution, a child's terms, and the payments with their receipts. */
export default async function FamilyFeesPage({
  searchParams,
}: {
  searchParams: Promise<{ child?: string | string[]; pay?: string | string[] }>;
}) {
  const { child: asked, pay } = await searchParams;
  const family = await requireFamily();
  const day = today();
  const fees = await familyFees(family, day);
  const child = typeof asked === "string" ? await childFees(family, asked, day) : null;
  // another family's year, an unknown one and a malformed one alike
  if (asked !== undefined && !child) notFound();
  const spans = [...new Set(fees.tables.map(months))];
  // with two years on the page (every row names its own) the line under the title is today's date
  const oneSpan = spans.length === 1 && !fees.tables.some((t) => t.rows.some((r) => r.yearLabel)) ? spans[0] : null;
  const online = await paysOnline(fees.tables.map((t) => t.institutionId));

  return (
    <div className="grid gap-6">
      <header className="grid">
        <h1 className="text-2xl font-semibold text-brand-deep">Fees</h1>
        <p className="text-sm text-muted-foreground">{oneSpan ?? formatLongDate(day)}, all amounts in AED</p>
      </header>
      <NotPaid pay={pay} />
      <Figures testId="fee-figures">
        <OwedTile value={fees.pending} testId="pending-now" />
        <Figure
          label={`To pay by the end of ${MONTH_NAMES[Number(day.slice(5, 7)) - 1]}`}
          value={<Money value={fees.toMonth} />}
        />
      </Figures>
      {fees.tables.map((t) => {
        const sumOf = (key: "month" | "pending" | "paid" | "total") => t.rows.reduce((sum, r) => sum + r[key], 0);
        const together = (key: Parameters<typeof sumOf>[0]) => <Money value={sumOf(key)} bare />;
        return (
          <Section key={t.institutionId} bare title={t.institutionName}>
            {!oneSpan && <p className="text-sm text-muted-foreground">{months(t)}</p>}
            <Table
              label={`Fees at ${t.institutionName}`}
              testId="fee-table"
              phone="cards"
              rows={t.rows}
              rowId={(r) => r.enrolmentId}
              rowCurrent={(r) => r.enrolmentId === asked}
              empty={null}
              columns={[
                {
                  key: "child",
                  header: "Child",
                  cell: (r) => {
                    const year = [
                      formatGrade(r.grade),
                      r.yearLabel && formatYear(r.yearLabel),
                      r.lastYear && "from last year",
                    ].filter(Boolean);
                    return (
                      <span className="grid justify-items-start">
                        <Link
                          href={`/family/fees?child=${r.enrolmentId}#child-terms`}
                          aria-label={[r.name, ...year].join(", ")} // a child with two years has two links
                          className={PARENT_LINK}
                        >
                          {r.name}
                        </Link>
                        <span className="text-xs text-muted-foreground">{year.join(", ")}</span>
                      </span>
                    );
                  },
                },
                ...(t.over
                  ? []
                  : [
                      {
                        key: "month",
                        header: "This month",
                        phone: "tile" as const,
                        type: "numeric" as const,
                        cell: (r: (typeof t.rows)[number]) => <Money value={r.month} bare />,
                      },
                    ]),
                {
                  key: "pending",
                  header: "Pending now",
                  phone: "tile",
                  type: "numeric",
                  cell: (r) => <Money value={r.pending} bare />,
                },
                {
                  key: "paid",
                  header: "Paid",
                  phone: "tile",
                  type: "numeric",
                  cell: (r) => <Money value={r.paid} bare />,
                },
                {
                  key: "total",
                  header: "Year",
                  phone: "pair",
                  type: "numeric",
                  cell: (r) => <Money value={r.total} bare />,
                },
              ]}
              totals={
                t.rows.length > 1
                  ? {
                      child: "Together",
                      month: together("month"),
                      pending: together("pending"),
                      paid: together("paid"),
                      total: together("total"),
                    }
                  : undefined
              }
            />
            {online.has(t.institutionId) && (sumOf("month") > 0 || sumOf("pending") > 0) && (
              <PayChoice
                institutionId={t.institutionId}
                institutionName={t.institutionName}
                month={t.over ? null : sumOf("month")}
                all={sumOf("pending")}
              />
            )}
          </Section>
        );
      })}
      {child && <ChildTerms child={child} />}
      <Section title="Payments">
        <Table
          label="Payments"
          testId="family-payments"
          rows={fees.payments}
          rowId={(p) => p.id}
          mark={(p) => (p.cancelled ? CANCELLED : MOVED[p.amount < 0 ? "out" : "in"])}
          empty={<EmptyState>No payment yet.</EmptyState>}
          columns={[
            { key: "date", header: "Date", phone: "line", cell: (p) => formatDate(p.on).replace(" ", "\u00a0") },
            { key: "child", header: "For", phone: "title", cell: (p) => p.child },
            { key: "method", header: "Method", phone: "line", cell: (p) => p.method },
            {
              key: "amount",
              header: "Amount",
              phone: "end",
              type: "numeric",
              // money given back, with a real minus as F2 writes it
              cell: (p) => (
                <>
                  {p.amount < 0 && "−"}
                  <Money value={Math.abs(p.amount)} bare />
                </>
              ),
            },
            { key: "receipt", header: "Receipt", cell: (p) => <Receipt p={p} /> },
          ]}
        />
      </Section>
    </div>
  );
}
