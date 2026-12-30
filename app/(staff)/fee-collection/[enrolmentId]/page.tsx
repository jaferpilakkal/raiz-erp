import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { notFound } from "next/navigation";
import { z } from "zod";
import { ActionForm } from "@/components/ActionForm";
import { Dialog } from "@/components/Dialog";
import { EmailState } from "@/components/EmailState";
import { DiscountForm, FeeLinesForm } from "@/components/FeeLinesForm";
import { Tooltip } from "@/components/ui/tooltip";
import { CancelReceiptForm, CarryButton, RefundForm } from "@/components/MoneyBack";
import { LinkPending } from "@/components/LinkPending";
import { PayLinkForm } from "@/components/fees/PayLinkForm";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { STATUS_ROLE } from "@/components/ui/status-roles";
import { Figure, Figures, Meter, OwedTile, PAIRS } from "@/components/ui/figures";
import { TermBadge } from "@/components/ui/term-badge";
import { buttonVariants } from "@/components/ui/button";
import { DateText } from "@/components/ui/date-text";
import { Empty } from "@/components/ui/empty";
import { Money } from "@/components/ui/money";
import { EmptyState } from "@/components/ui/empty-state";
import type { PlanRow } from "@/lib/applications/fee-plan";
import { STATUS_LABEL } from "@/lib/applications/labels";
import { CANCELLED, MOVED } from "@/components/ui/marks";
import { MetaList } from "@/components/ui/meta-list";
import { Page } from "@/components/ui/page";
import { Section } from "@/components/ui/section";
import { PageHeader } from "@/components/ui/page-header";
import { Table } from "@/components/ui/table";
import { sendReceiptAction } from "@/lib/actions/email";
import { requireUser } from "@/lib/auth";
import { authorize } from "@/lib/authz";
import { today } from "@/lib/db/applications";
import { studentFees } from "@/lib/db/collection";
import { payLinkFor } from "@/lib/db/online";
import { lastSends, parentAddresses } from "@/lib/db/email";
import { termRequests } from "@/lib/db/refund-requests";
import { REASON_LABEL, SHORT_ACTIVITY } from "@/lib/db/review";
import { MODE, REFUND_MODES } from "@/lib/documents/receipt";
import { emailOn } from "@/lib/email/mailer";
import { uniqueAddresses } from "@/lib/email/messages";
import { discountLabel } from "@/lib/fees";
import { monthColumns } from "@/lib/fees/terms";
import { formatAdmissionType, formatClass, formatDiscount, formatMoney, formatPhone, formatYear } from "@/lib/format";
import { ScrollBox } from "@/components/ui/scroll-box";
import { InstitutionName } from "@/components/ui/institution-name";

/** Only what the client form prices with (no dates or audit columns cross to the browser). */
const forClient = (r: PlanRow): PlanRow => ({
  id: r.id,
  kind: r.kind,
  feeTypeId: r.feeTypeId,
  label: r.label,
  chargeBasis: r.chargeBasis,
  amount: r.amount,
  standardAmount: r.standardAmount,
  isOverridden: r.isOverridden,
  isRemoved: r.isRemoved,
  sortOrder: r.sortOrder,
  areaName: r.areaName,
  areaId: r.areaId,
  monthMask: r.monthMask,
  term: r.term,
  monthAmounts: r.monthAmounts,
});
/** An amount with its sign: −760 (a real minus), +760. */
const signed = (n: number) => (
  <>
    {n < 0 ? "−" : "+"}
    <Money value={Math.abs(n)} bare />
  </>
);

/**
 * Fee collection › one student's fees (F2), read-only for now: the terms, the fee lines with their months, discounts,
 * payments and the activity. Collecting, the term statement and changes to the lines come in M12 and M13.
 */
export default async function StudentFeesPage({
  params,
  searchParams,
}: {
  params: Promise<{ enrolmentId: string }>;
  searchParams: Promise<{
    receipt?: string | string[];
    view?: string | string[];
    refund?: string | string[];
    cancel?: string | string[];
    request?: string | string[];
    activity?: string | string[];
    link?: string | string[];
  }>;
}) {
  const { enrolmentId } = await params;
  const { receipt, view, refund, cancel, request, activity: showActivity, link } = await searchParams;
  const user = await requireUser();
  const id = z.uuid().safeParse(enrolmentId);
  const fees = id.success ? await studentFees(user, id.data, today()) : null;
  if (!fees) notFound();
  const { header: h, terms, year, lines, discounts, payments, movements, paidThisYear, plan } = fees;
  // Activity, newest first: the latest five, then "Show full activity" loads the rest (the owner, 8 Dec 2026)
  const fullActivity = showActivity === "all" || fees.activity.length <= SHORT_ACTIVITY;
  const activity = fullActivity ? fees.activity : fees.activity.slice(0, SHORT_ACTIVITY);
  const canCollect = authorize(user, "fee.collect", { institutionId: h.institutionId }).ok;
  // the switches: only for who may save (decision 12), and only once the plan is frozen
  const canAdjust =
    !!plan && h.status !== "completed" && authorize(user, "fee.adjust", { institutionId: h.institutionId }).ok;
  // money back: carry for who has fee.carry, refund for who has fee.refund (the accountant and the admins), cancel
  // for who has receipt.cancel (the admins); who may only ask (the officer) gets Request refund (owner, 8 Dec 2026)
  const canCarry = authorize(user, "fee.carry", { institutionId: h.institutionId }).ok;
  const canRefund = authorize(user, "fee.refund", { institutionId: h.institutionId }).ok;
  const canCancel = authorize(user, "receipt.cancel", { institutionId: h.institutionId }).ok;
  const canRequest = !canRefund && authorize(user, "refund.request", { institutionId: h.institutionId }).ok;
  const requests = canCarry || canRefund || canRequest ? await termRequests(enrolmentId) : new Map<number, never>();
  const paymentsStarted = payments.some((p) => !p.cancelled); // as the save rule counts them
  const back = `/fee-collection/${enrolmentId}`;
  // "Payment link" (P12): for who may collect, where paying online is open and something is to pay
  const linkFor = canCollect ? await payLinkFor(h.institutionId, enrolmentId) : null;
  const refundTerm = canRefund && typeof refund === "string" ? terms.find((t) => String(t.n) === refund) : undefined;
  const cancelling =
    canCancel && typeof cancel === "string" ? payments.find((p) => p.id === cancel && !p.cancelled) : undefined;
  const requestTerm =
    canRequest && typeof request === "string"
      ? terms.find((t) => String(t.n) === request && requests.get(t.n)?.status !== "pending")
      : undefined;
  const overpaidTerms = terms.filter((t) => t.overpaid > 0 && (canCarry || canRefund || canRequest));
  /** What became of a term's refund request: waiting, or declined with its reason. */
  const requestState = (n: number) => {
    const r = requests.get(n);
    return (
      r && (
        <p className="text-sm" data-testid={`request-state-${n}`}>
          {r.status === "pending" ? (
            <>
              Refund requested · waiting (<Money value={r.amount} />)
              {canRefund && (
                <>
                  {" "}
                  <Link href="/fee-collection/refund-requests" className="font-semibold underline">
                    Open refund requests
                  </Link>
                </>
              )}
            </>
          ) : (
            <>Declined: {r.declineReason}</>
          )}
        </p>
      )
    );
  };
  // payments and what moved after them, newest first by the date shown
  const ledger = [
    ...payments.map((p) => ({ on: p.receivedOn, at: +p.createdAt, p, m: null })),
    ...movements.map((m) => ({ on: m.on, at: +m.at, p: null, m })),
  ].sort((a, b) => b.on.localeCompare(a.on) || b.at - a.at);
  const balance = year.total - year.paid;
  // the dialog opens only for a receipt of this student's own payments
  const shown =
    typeof receipt === "string" ? payments.find((p) => !p.cancelled && p.documentId === receipt) : undefined;
  // the receipt's mail to the parents: what the dialog says about it (the owner, 8 Dec 2026)
  const mailOn = emailOn();
  const [parents, sends] = shown?.documentId
    ? await Promise.all([parentAddresses([enrolmentId]), lastSends([shown.documentId])])
    : [];
  const mailTo = uniqueAddresses(parents?.get(enrolmentId) ?? []);
  const mailed = shown?.documentId ? sends?.get(shown.documentId) : undefined;

  const months = monthColumns(fees.feeYear);
  const linesView = (
    <ScrollBox className="overflow-x-auto">
      <Table
        label="Fee lines"
        testId="fee-lines"
        tiles="Show each month"
        rows={lines}
        rowId={(l) => l.key}
        rowTestId={() => "fee-line"}
        empty={<EmptyState>No fee lines.</EmptyState>}
        columns={[
          {
            key: "particular",
            header: "Particular",
            cell: (l) => (
              <>
                {l.label}
                {l.overridden && l.standardAmount !== null && (
                  <span className="ml-2 text-xs text-muted-foreground">
                    standard <Money value={l.standardAmount} />
                  </span>
                )}
              </>
            ),
          },
          {
            key: "charged",
            header: "Charged",
            phone: "line",
            cell: (l) => (
              <span className="text-xs whitespace-nowrap text-muted-foreground">
                {l.basis === "one_time"
                  ? `One-time, Term ${l.term}`
                  : l.kind === "tuition"
                    ? "Monthly"
                    : `Monthly, ${formatMoney(l.amount)}`}
              </span>
            ),
          },
          ...months.map(({ bit, name, term, span }) => ({
            key: `m${bit}`,
            header: name,
            phone: "tile" as const,
            type: "numeric" as const,
            shaded: term === fees.currentTerm,
            cell: (l: (typeof lines)[number]) => {
              if (l.basis !== "one_time") {
                const f = l.figures[bit];
                return f === null || f === undefined ? "" : <Money value={f} bare />;
              }
              // a one-time fee sits under its term: one cell across that term's months
              if (!span) return "";
              return { span, label: `Term ${term}`, content: l.term === term ? <Money value={l.amount} bare /> : "" };
            },
          })),
          {
            key: "year",
            header: "Year (AED)",
            phone: "end" as const,
            type: "numeric" as const,
            cell: (l) => (
              <span className="font-semibold">
                <Money value={l.annual} bare />
              </span>
            ),
          },
        ]}
        totals={{
          particular: "Term total",
          ...Object.fromEntries(
            months
              .filter((m) => m.span)
              .map(({ bit, term, span }) => [
                `m${bit}`,
                { span, label: `Term ${term}`, content: <Money value={terms[term - 1]!.total} bare /> },
              ]),
          ),
          year: <Money value={year.total} bare />,
        }}
      />
    </ScrollBox>
  );
  const discountsView = (
    <>
      {discounts.length ? (
        <ul className="grid gap-1 text-sm">
          {discounts.map((d) => (
            <li key={d.kind}>
              {discountLabel(d.name)}: {formatDiscount(d.percent, d.flat)} on tuition fee
            </li>
          ))}
        </ul>
      ) : (
        <EmptyState>No discounts.</EmptyState>
      )}
    </>
  );

  return (
    <Page template="record" className="grid gap-5">
      <div className="grid gap-3">
        <PageHeader
          title={h.studentName}
          person={h.studentName}
          dock
          breadcrumb={[{ label: "Fee accounts", href: "/fee-collection" }, { label: h.studentName }]}
          status={<Badge role={STATUS_ROLE[h.status]}>{STATUS_LABEL[h.status]}</Badge>}
          meta={
            <MetaList>
              {h.admissionNo}
              {formatClass(h.grade)}
              <InstitutionName name={h.institutionName} />
              {formatYear(h.yearLabel, { ay: true })}
              {h.fatherName ? `Father ${h.fatherName}` : null}
              {h.fatherName && h.fatherPhone ? formatPhone(h.fatherPhone) : null}
              <span data-desk="">{formatAdmissionType(h.admissionType)}</span>
              <span data-desk="">Transport: {h.transportArea ?? <Empty />}</span>
            </MetaList>
          }
          actions={
            <>
              {canCollect && balance > 0 && (
                <Link
                  href={`/fee-collection/${enrolmentId}/collect`}
                  className={buttonVariants()}
                  data-testid="collect-fee"
                >
                  Collect fee
                  <LinkPending />
                </Link>
              )}
              {linkFor && (
                <Link href={`${back}?link=1`} scroll={false} className={buttonVariants({ variant: "secondary" })}>
                  Payment link
                </Link>
              )}
              <Link
                href={`/fee-collection/${enrolmentId}/statement?term=${fees.currentTerm}`}
                className={buttonVariants({ variant: "secondary" })}
                data-testid="print-statement"
              >
                Statement
              </Link>
            </>
          }
        />
        {canCollect && balance <= 0 && <EmptyState>Nothing left to pay this year.</EmptyState>}
      </div>

      <Figures stack testId="terms">
        {terms.map((t) => (
          <Figure
            key={t.n}
            testId={`term-${t.n}`}
            label={
              <p>
                Term {t.n} ({t.months})
              </p>
            }
            status={<TermBadge state={t.state} />}
            value={<Money value={t.total} />}
          >
            <Meter value={t.paid} total={t.total} />
            <dl className={PAIRS}>
              <dt>Paid</dt>
              <dd>
                <Money value={t.paid} />
              </dd>
              {t.due ? (
                <>
                  <dt>Pending</dt>
                  <dd className="font-semibold">
                    <Money value={Math.max(t.total - t.paid, 0)} />
                  </dd>
                </>
              ) : (
                <>
                  <dt>Due from</dt>
                  <dd>
                    <DateText value={t.dueFrom} />
                  </dd>
                </>
              )}
            </dl>
          </Figure>
        ))}
        <OwedTile value={year.dueNow} testId="year-box">
          <dl className={PAIRS}>
            <dt>Year</dt>
            <dd>
              <Money value={year.total} />
            </dd>
            <dt>Paid</dt>
            <dd>
              <Money value={year.paid} />
            </dd>
            <dt>Not yet due</dt>
            <dd data-testid="year-to-come">
              <Money value={year.toCome} />
            </dd>
            {fees.overpaid > 0 && (
              <>
                <dt>Overpaid, not carried</dt>
                <dd data-testid="year-overpaid">
                  <Money value={fees.overpaid} />
                </dd>
              </>
            )}
          </dl>
        </OwedTile>
      </Figures>

      {overpaidTerms.map((t) => (
        <Alert key={t.n} tone="warning" className="grid gap-3" testId={`overpaid-${t.n}`}>
          <h2 className="text-base font-semibold">
            Overpaid <Money value={t.overpaid} /> in Term {t.n}
          </h2>
          <div className="flex flex-wrap items-start gap-2">
            {canCarry && t.n < 3 && requests.get(t.n)?.status !== "pending" && (
              <CarryButton enrolmentId={enrolmentId} term={t.n as 1 | 2} amount={t.overpaid} />
            )}
            {canRefund && (
              <Link
                href={`${back}?refund=${t.n}`}
                className={buttonVariants({ variant: "secondary" })}
                data-testid={`refund-${t.n}`}
              >
                Refund
              </Link>
            )}
            {canRequest && requests.get(t.n)?.status !== "pending" && (
              <Link
                href={`${back}?request=${t.n}`}
                className={buttonVariants({ variant: "secondary" })}
                data-testid={`request-refund-${t.n}`}
              >
                Request refund
              </Link>
            )}
          </div>
          {requestState(t.n)}
        </Alert>
      ))}
      {/* a request outlives its overpaid money (carried since): its state still shows, the money actions do not */}
      {terms
        .filter((t) => t.overpaid <= 0 && requests.has(t.n))
        .map((t) => (
          <Alert key={t.n} tone="neutral" className="grid gap-1" testId={`request-${t.n}`}>
            <h2 className="text-base font-semibold">Refund request, Term {t.n}</h2>
            {requestState(t.n)}
            <p className="text-sm">Term {t.n} is no longer overpaid.</p>
          </Alert>
        ))}

      {canAdjust ? (
        <div data-testid="fee-lines">
          <FeeLinesForm
            enrolmentId={enrolmentId}
            version={plan.version}
            year={fees.feeYear}
            admissionType={plan.admissionType}
            rows={plan.rows.map(forClient)}
            discounts={plan.discounts}
            addFrom={plan.addFrom}
            paymentsStarted={paymentsStarted}
            view={linesView}
          />
        </div>
      ) : (
        <div className="min-w-0" data-testid="fee-lines">
          <Section title="Fee lines and months">{linesView}</Section>
        </div>
      )}
      {/* transport's months and area are changed in Transportation alone (stage 3, DR-68) */}
      <p className="text-sm">
        <Link
          href={`/transport/students/${enrolmentId}`}
          className="font-semibold underline max-md:block max-md:rounded-lg max-md:bg-(--soft) max-md:py-3 max-md:text-center max-md:no-underline"
        >
          {authorize(user, "transport.manage", { institutionId: h.institutionId }).ok
            ? "Change it in Transportation"
            : "See transport"}
        </Link>
      </p>

      {canAdjust ? (
        <div data-testid="discounts">
          <DiscountForm
            enrolmentId={enrolmentId}
            version={plan.version}
            officer={
              plan.discounts
                .filter((d) => d.kind === "officer")
                .map((d) => ({ name: d.name, percent: d.percent, flat: d.flat }))[0] ?? null
            }
            sibling={plan.discounts.find((d) => d.kind === "sibling" && (d.percent > 0 || d.flat > 0)) ?? null}
            paymentsStarted={paymentsStarted}
            view={discountsView}
          />
        </div>
      ) : (
        <div className="min-w-0" data-testid="discounts">
          <Section title="Discounts">{discountsView}</Section>
        </div>
      )}

      <div className="grid gap-5">
        <div className="min-w-0" data-testid="payments">
          <Section title="Payments">
            {ledger.length ? (
              <ScrollBox className="overflow-x-auto">
                <Table
                  label="Payments"
                  rows={ledger}
                  rowId={({ p, m }) => (p ? p.id : m!.id)}
                  mark={({ p, m }) =>
                    p ? (p.cancelled ? CANCELLED : MOVED.in) : m!.kind === "refund" ? MOVED.out : MOVED.between
                  }
                  rowTestId={({ p, m }) => (p ? "payment" : m!.kind === "refund" ? "refund-row" : "carry-row")}
                  empty={null}
                  columns={[
                    {
                      key: "date",
                      header: "Date",
                      phone: "line",
                      type: "date",
                      cell: ({ p, m }) => <DateText value={p ? p.receivedOn : m!.on} />,
                    },
                    {
                      key: "receipt",
                      header: "Receipt no.",
                      phone: "title",
                      type: "status",
                      cell: ({ p, m }) =>
                        p ? (
                          p.cancelled ? (
                            <Tooltip content={p.cancelled.reason}>
                              <s tabIndex={0}>{p.receiptNo}</s>
                            </Tooltip>
                          ) : p.documentId ? (
                            <Link
                              href={`${back}?receipt=${p.documentId}&view=1`}
                              className={buttonVariants({ variant: "link", className: "whitespace-nowrap!" })}
                            >
                              {p.receiptNo}
                            </Link>
                          ) : (
                            p.receiptNo
                          )
                        ) : m!.kind === "refund" ? (
                          m!.creditNoteNo
                        ) : (
                          <Empty />
                        ),
                    },
                    {
                      key: "mode",
                      header: "Method",
                      phone: "line",
                      type: "status",
                      cell: ({ p, m }) =>
                        p ? (
                          p.cancelled ? (
                            <span className="text-muted-foreground">{MODE[p.mode]}</span>
                          ) : (
                            MODE[p.mode]
                          )
                        ) : m!.kind === "refund" ? (
                          MODE[m!.mode]
                        ) : (
                          <Empty />
                        ),
                    },
                    {
                      key: "reference",
                      header: "Reference",
                      phone: "pair",
                      cell: ({ p, m }) =>
                        p ? (
                          p.cancelled ? (
                            <span className="text-muted-foreground">{p.reference || <Empty />}</span>
                          ) : (
                            p.reference || <Empty />
                          )
                        ) : (
                          (m!.kind === "refund" && m!.reference) || <Empty />
                        ),
                    },
                    {
                      key: "paidTo",
                      header: "Paid to",
                      phone: "line",
                      type: "status",
                      cell: ({ p, m }) => {
                        if (!p) {
                          return m!.kind === "refund"
                            ? `Refund, Term ${m!.term}`
                            : m!.kind === "carry_out"
                              ? `Carried to Term ${m!.term + 1}`
                              : `Carried from Term ${m!.term - 1}`;
                        }
                        const paidTo = p.terms.map((t) => `Term ${t.term} ${formatMoney(t.amount)}`).join(", ");
                        return p.cancelled ? <span className="text-muted-foreground">{paidTo}</span> : paidTo;
                      },
                    },
                    {
                      key: "amount",
                      header: "Amount",
                      phone: "end",
                      type: "money",
                      cell: ({ p, m }) =>
                        p ? (
                          p.cancelled ? (
                            <span className="text-muted-foreground">
                              <Money value={p.amount} bare />
                            </span>
                          ) : (
                            <Money value={p.amount} bare />
                          )
                        ) : (
                          signed(m!.amount)
                        ),
                    },
                    {
                      key: "documents",
                      header: "Documents",
                      type: "actions",
                      cell: ({ p, m }) =>
                        p ? (
                          <>
                            {p.documentId && (
                              // a plain link: a prefetch would count as a download (each serve is recorded)
                              <a
                                href={`/api/documents/${p.documentId}?via=download`}
                                className={buttonVariants({ variant: "link" })}
                              >
                                PDF
                              </a>
                            )}
                            {p.cancelled?.creditNoteId && (
                              <a
                                href={`/api/documents/${p.cancelled.creditNoteId}?via=download`}
                                className={`${buttonVariants({ variant: "link" })} ml-3`}
                              >
                                Credit note
                              </a>
                            )}
                            {/* a carried-over payment has no receipt, so no receipt dialog: its Cancel stays here */}
                            {canCancel && !p.cancelled && !p.documentId && (
                              <Link
                                href={`${back}?cancel=${p.id}`}
                                className={buttonVariants({ variant: "ghost-danger", size: "sm" })}
                                data-testid="cancel-receipt"
                              >
                                Cancel payment
                              </Link>
                            )}
                          </>
                        ) : (
                          <>
                            {m!.kind === "refund" && m!.letterId && (
                              <a
                                href={`/api/documents/${m!.letterId}?via=download`}
                                className={buttonVariants({ variant: "link" })}
                              >
                                Refund letter
                              </a>
                            )}
                            {m!.kind === "refund" && m!.creditNoteId && (
                              <a
                                href={`/api/documents/${m!.creditNoteId}?via=download`}
                                className={`${buttonVariants({ variant: "link" })} ml-3`}
                              >
                                Credit note
                              </a>
                            )}
                          </>
                        ),
                    },
                  ]}
                  rowAfter={({ p }) =>
                    p?.cancelled && (
                      <tr data-testid="cancelled-note" className="border-b border-border">
                        <td colSpan={7} className="px-3 py-2 text-xs text-muted-foreground">
                          <div className="flex flex-wrap items-center gap-2">
                            <MetaList>
                              Cancelled
                              {p.cancelled.creditNoteNo || "no credit note"}
                              {p.cancelled.reason}
                            </MetaList>
                          </div>
                        </td>
                      </tr>
                    )
                  }
                  totals={{
                    date: { span: 5, content: "Paid this year" },
                    amount: <Money value={paidThisYear} bare />,
                  }}
                />
              </ScrollBox>
            ) : (
              <EmptyState>No payments yet.</EmptyState>
            )}
          </Section>
        </div>
        <div className="min-w-0" data-testid="activity">
          <Section title="Activity">
            {activity.length ? (
              <ol className="grid gap-3 text-sm">
                {activity.map((a, i) => (
                  <li key={i}>
                    <div className="flex flex-wrap justify-between gap-2">
                      <span className="inline-block font-semibold first-letter:uppercase">
                        {a.title ?? REASON_LABEL[a.reason ?? ""] ?? "Changed"}
                      </span>
                      <span className="text-muted-foreground">
                        <MetaList>
                          {a.actorName ?? "System"}
                          <DateText value={a.at} />
                        </MetaList>
                      </span>
                    </div>
                    {a.notes.length > 0 && (
                      <div className="text-muted-foreground" data-testid="fee-note">
                        {a.notes.map((n, j) => (
                          <p key={j} className="first-letter:uppercase">
                            {n}
                          </p>
                        ))}
                      </div>
                    )}
                    {a.changes.map((c) => (
                      <p key={c.label} className="text-muted-foreground">
                        {c.label}: {c.from} <ArrowRight aria-hidden="true" className="inline size-3.5" />
                        <span className="sr-only">to</span> {c.to}
                      </p>
                    ))}
                  </li>
                ))}
              </ol>
            ) : (
              <EmptyState>No activity yet.</EmptyState>
            )}
            {!fullActivity && (
              <Link
                href={`${back}?activity=all`}
                scroll={false}
                className="mt-3 inline-block text-sm font-semibold underline"
              >
                Show full activity
              </Link>
            )}
          </Section>
        </div>
      </div>
      {linkFor && link === "1" && (
        <Dialog title={`Payment link for ${h.studentName}`} closeHref={back} closeButton={false}>
          <PayLinkForm enrolmentId={enrolmentId} {...linkFor} closeHref={back} />
        </Dialog>
      )}
      {refundTerm && refundTerm.overpaid > 0 && (
        <Dialog title={`Refund for ${h.studentName}, Term ${refundTerm.n}`} closeHref={back} closeButton={false}>
          <RefundForm
            enrolmentId={enrolmentId}
            term={refundTerm.n}
            overpaid={refundTerm.overpaid}
            today={today()}
            modes={REFUND_MODES}
            closeHref={back}
          />
        </Dialog>
      )}
      {requestTerm && requestTerm.overpaid > 0 && (
        <Dialog
          title={`Request a refund for ${h.studentName}, Term ${requestTerm.n}`}
          closeHref={back}
          closeButton={false}
        >
          <p className="mb-3 text-sm text-muted-foreground">
            Whoever approves it records how the money was paid back. Nothing changes until then.
          </p>
          <RefundForm
            kind="request"
            enrolmentId={enrolmentId}
            term={requestTerm.n}
            overpaid={requestTerm.overpaid}
            today={today()}
            modes={REFUND_MODES}
            closeHref={back}
          />
        </Dialog>
      )}
      {cancelling && (
        <Dialog
          title={`Cancel ${cancelling.imported ? "payment" : "receipt"} ${cancelling.receiptNo}`}
          closeHref={back}
          closeButton={false}
        >
          <div className="text-sm" data-testid="cancel-facts">
            <MetaList>
              {h.studentName}
              <DateText value={cancelling.receivedOn} />
              {MODE[cancelling.mode]}
              <Money value={cancelling.amount} />
            </MetaList>
          </div>
          <p className="mt-1 mb-3 text-sm text-muted-foreground">
            {cancelling.imported
              ? "A payment carried over from the sheet: it keeps its number, its money leaves the terms, and no credit note is made."
              : "The receipt keeps its number and prints CANCELLED; a credit note reverses its VAT."}
          </p>
          <CancelReceiptForm paymentId={cancelling.id} closeHref={back} imported={cancelling.imported} />
        </Dialog>
      )}
      {shown?.documentId && (
        <Dialog
          title={view ? "Receipt" : "Payment saved"}
          closeHref={back}
          footer={
            canCancel && (
              <Link
                href={`${back}?cancel=${shown.id}`}
                className={buttonVariants({ variant: "ghost-danger", className: "-ml-3" })}
                data-testid="cancel-receipt"
              >
                Cancel receipt
              </Link>
            )
          }
        >
          <p className="text-2xl font-semibold" data-testid="receipt-no">
            {shown.receiptNo}
          </p>
          <div className="mt-1 text-sm">
            <MetaList>
              {h.studentName}
              <Money value={shown.amount} />
              {MODE[shown.mode]}
              <DateText value={shown.receivedOn} />
            </MetaList>
          </div>
          <p className="mt-1 text-sm text-muted-foreground">
            Paid to {shown.terms.map((t) => `Term ${t.term} ${formatMoney(t.amount)}`).join(", ")}
          </p>
          <div className="mt-4 flex flex-wrap gap-2">
            {/* straight after a save the family is served: the list, its box ready, is where the next one starts */}
            {!view && canCollect && (
              <Link href="/fee-collection" className={buttonVariants()}>
                Next student
                <LinkPending />
              </Link>
            )}
            <a
              href={`/api/documents/${shown.documentId}?via=print`}
              target="_blank"
              rel="noopener"
              className={buttonVariants({ variant: view || !canCollect ? "primary" : "secondary" })}
            >
              Print receipt
            </a>
            <a
              href={`/api/documents/${shown.documentId}?via=download`}
              className={buttonVariants({ variant: "secondary" })}
            >
              Download
            </a>
          </div>
          <div className="mt-4 grid gap-2" data-testid="receipt-email">
            <EmailState on={mailOn} to={mailTo} state={mailed} waiting={!view} />
            {/* straight after a save the mail is on its way: the button comes once its outcome is known */}
            {mailOn && mailTo.length > 0 && (mailed || view) && (
              <ActionForm action={sendReceiptAction.bind(null, shown.documentId)} submit="Send again" />
            )}
          </div>
        </Dialog>
      )}
    </Page>
  );
}
