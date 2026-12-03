import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { Fragment } from "react";
import { notFound } from "next/navigation";
import { z } from "zod";
import { Dialog } from "@/components/Dialog";
import { DiscountForm, FeeLinesForm } from "@/components/FeeLinesForm";
import { CancelReceiptForm, CarryButton, RefundForm } from "@/components/MoneyBack";
import { LinkPending } from "@/components/LinkPending";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { STATUS_ROLE } from "@/components/ui/status-roles";
import { TermBadge } from "@/components/ui/term-badge";
import { buttonVariants } from "@/components/ui/button";
import { DateText } from "@/components/ui/date-text";
import { Empty } from "@/components/ui/empty";
import { Money } from "@/components/ui/money";
import { EmptyState } from "@/components/ui/empty-state";
import type { PlanRow } from "@/lib/applications/fee-plan";
import { STATUS_LABEL } from "@/lib/applications/labels";
import { MetaList } from "@/components/ui/meta-list";
import { Page } from "@/components/ui/page";
import { Section } from "@/components/ui/section";
import { PageHeader } from "@/components/ui/page-header";
import { requireUser } from "@/lib/auth";
import { authorize } from "@/lib/authz";
import { today } from "@/lib/db/applications";
import { studentFees } from "@/lib/db/collection";
import { REASON_LABEL } from "@/lib/db/review";
import { MODE } from "@/lib/documents/receipt";
import { discountLabel } from "@/lib/fees";
import { formatAdmissionType, formatClass, formatDiscount, formatMoney, formatPhone, formatYear } from "@/lib/format";

const MONTHS = ["Apr", "May", "Jun", "Sep", "Oct", "Nov", "Dec", "Jan", "Feb", "Mar"];
const SPANS = [3, 4, 3]; // the months of Terms 1, 2 and 3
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
});
/** An amount with its sign: −760 (a real minus), +760. */
const signed = (n: number) => (
  <>
    {n < 0 ? "−" : "+"}
    <Money value={Math.abs(n)} bare />
  </>
);
const KPI = "grid content-start gap-2 rounded-lg border bg-card p-4";
// the two raw tables below keep their month grid, spanning cells and row hooks, which the data table has no place for
const rawTable =
  "w-full text-sm [&_td:first-child]:pl-0 [&_td:last-child]:pr-0 [&_th:first-child]:pl-0 [&_th:last-child]:pr-0 [&_th]:bg-transparent";

/**
 * Fee collection › one student's fees (F2), read-only for now: the terms, the fee lines with their months, discounts,
 * payments and the activity. Collecting, the term statement and changes to the lines come in M12 and M13.
 */
export default async function StudentFeesPage({
  params,
  searchParams,
}: {
  params: Promise<{ enrolmentId: string }>;
  searchParams: Promise<{ receipt?: string | string[]; refund?: string | string[]; cancel?: string | string[] }>;
}) {
  const { enrolmentId } = await params;
  const { receipt, refund, cancel } = await searchParams;
  const user = await requireUser();
  const id = z.uuid().safeParse(enrolmentId);
  const fees = id.success ? await studentFees(user, id.data, today()) : null;
  if (!fees) notFound();
  const { header: h, terms, year, lines, discounts, activity, payments, movements, paidThisYear, plan } = fees;
  const canCollect = authorize(user, "fee.collect", { institutionId: h.institutionId }).ok;
  // the switches: only for who may save (decision 12), and only once the plan is frozen
  const canAdjust = !!plan && authorize(user, "fee.adjust", { institutionId: h.institutionId }).ok;
  // money back: carry for who has fee.carry, refund and cancel for who has fee.refund (the super admin)
  const canCarry = authorize(user, "fee.carry", { institutionId: h.institutionId }).ok;
  const canRefund = authorize(user, "fee.refund", { institutionId: h.institutionId }).ok;
  const paymentsStarted = payments.some((p) => !p.cancelled); // as the save rule counts them
  const back = `/fee-collection/${enrolmentId}`;
  const refundTerm = canRefund && typeof refund === "string" ? terms.find((t) => String(t.n) === refund) : undefined;
  const cancelling =
    canRefund && typeof cancel === "string" ? payments.find((p) => p.id === cancel && !p.cancelled) : undefined;
  const overpaidTerms = terms.filter((t) => t.overpaid > 0 && (canCarry || canRefund));
  // payments and what moved after them, newest first by the date shown
  const ledger = [
    ...payments.map((p) => ({ on: p.receivedOn, at: +p.createdAt, p, m: null })),
    ...movements.map((m) => ({ on: m.on, at: +m.at, p: null, m })),
  ].sort((a, b) => b.on.localeCompare(a.on) || b.at - a.at);
  const balance = year.total - year.paid;
  // the dialog opens only for a receipt of this student's own payments
  const shown =
    typeof receipt === "string" ? payments.find((p) => !p.cancelled && p.documentId === receipt) : undefined;

  const linesView = (
    <div className="overflow-x-auto">
      <table className={rawTable}>
        <thead>
          <tr>
            <th className="text-left">Particular</th>
            <th className="text-left">Charged</th>
            {MONTHS.map((m) => (
              <th key={m} className="px-2 text-right">
                {m}
              </th>
            ))}
            <th className="text-right">Year (AED)</th>
          </tr>
        </thead>
        <tbody>
          {lines.map((l) => (
            <tr key={l.key} className="border-t" data-testid="fee-line">
              <td className="py-2 px-3">
                {l.label}
                {l.overridden && l.standardAmount !== null && (
                  <span className="ml-2 text-xs text-muted-foreground">
                    standard <Money value={l.standardAmount} />
                  </span>
                )}
              </td>
              <td className="py-2 px-3 text-xs whitespace-nowrap text-muted-foreground">
                {l.basis === "one_time"
                  ? `One-time, Term ${l.term}`
                  : l.kind === "tuition"
                    ? "Monthly"
                    : `Monthly, ${formatMoney(l.amount)}`}
              </td>
              {l.basis === "one_time"
                ? SPANS.map((span, i) => (
                    <td key={i} colSpan={span} className="px-2 text-right">
                      {l.term === i + 1 ? <Money value={l.amount} bare /> : ""}
                    </td>
                  ))
                : l.figures.map((m, i) => (
                    <td key={i} className="px-2 text-right">
                      {m === null ? "" : <Money value={m} bare />}
                    </td>
                  ))}
              <td className="px-3 py-2 text-right font-medium">
                <Money value={l.annual} bare />
              </td>
            </tr>
          ))}
          <tr className="border-t font-medium">
            <td className="py-2">Term total</td>
            <td />
            {SPANS.map((span, i) => (
              <td key={i} colSpan={span} className="px-2 text-right">
                <Money value={terms[i]!.total} bare />
              </td>
            ))}
            <td className="px-3 py-2 text-right">
              <Money value={year.total} bare />
            </td>
          </tr>
        </tbody>
      </table>
    </div>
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
          breadcrumb={[{ label: "Fee accounts", href: "/fee-collection" }, { label: h.studentName }]}
          status={<Badge role={STATUS_ROLE[h.status]}>{STATUS_LABEL[h.status]}</Badge>}
          meta={
            <MetaList>
              {h.admissionNo}
              {formatClass(h.grade)}
              {h.institutionName}
              {formatYear(h.yearLabel, { ay: true })}
              {h.fatherName ? `Father ${h.fatherName}` : null}
              {h.fatherName && h.fatherPhone ? formatPhone(h.fatherPhone) : null}
              {formatAdmissionType(h.admissionType)}
              <>Transport: {h.transportArea ?? <Empty />}</>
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

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4" data-testid="terms">
        {terms.map((t) => (
          <div key={t.n} className={KPI} data-testid={`term-${t.n}`}>
            <p className="text-sm text-muted-foreground">
              Term {t.n} ({t.months})
            </p>
            <p className="text-2xl font-semibold">
              <Money value={t.total} />
            </p>
            <dl className="grid grid-cols-2 gap-x-3 text-sm">
              <dt>Paid</dt>
              <dd className="text-right">
                <Money value={t.paid} />
              </dd>
              {t.due ? (
                <>
                  <dt>Pending</dt>
                  <dd className="text-right font-medium">
                    <Money value={Math.max(t.total - t.paid, 0)} />
                  </dd>
                </>
              ) : (
                <>
                  <dt>Due from</dt>
                  <dd className="text-right">
                    <DateText value={t.dueFrom} />
                  </dd>
                </>
              )}
            </dl>
            <div>
              <TermBadge state={t.state} />
            </div>
          </div>
        ))}
        <div className={`${KPI} bg-muted/40`} data-testid="year-box">
          <p className="text-sm text-muted-foreground">Year</p>
          <p className="text-2xl font-semibold">
            <Money value={year.total} />
          </p>
          <dl className="grid grid-cols-2 gap-x-3 text-sm">
            <dt>Paid</dt>
            <dd className="text-right">
              <Money value={year.paid} />
            </dd>
            <dt>Due now</dt>
            <dd className="text-right font-medium">
              <Money value={year.dueNow} />
            </dd>
            <dt>Still to come</dt>
            <dd className="text-right">
              <Money value={year.toCome} />
            </dd>
          </dl>
        </div>
      </div>

      {overpaidTerms.map((t) => (
        <Alert key={t.n} tone="warning" className="grid gap-3" testId={`overpaid-${t.n}`}>
          <h2 className="text-base font-semibold">
            Overpaid <Money value={t.overpaid} /> in Term {t.n}
          </h2>
          <div className="flex flex-wrap items-start gap-2">
            {canCarry && t.n < 3 && <CarryButton enrolmentId={enrolmentId} term={t.n as 1 | 2} amount={t.overpaid} />}
            {canRefund && (
              <Link
                href={`${back}?refund=${t.n}`}
                className={buttonVariants({ variant: "secondary" })}
                data-testid={`refund-${t.n}`}
              >
                Refund
              </Link>
            )}
          </div>
        </Alert>
      ))}

      {canAdjust ? (
        <div data-testid="fee-lines">
          <FeeLinesForm
            enrolmentId={enrolmentId}
            version={plan.version}
            admissionType={plan.admissionType}
            rows={plan.rows.map(forClient)}
            discounts={plan.discounts}
            zones={plan.zones}
            paymentsStarted={paymentsStarted}
            view={linesView}
          />
        </div>
      ) : (
        <div className="min-w-0" data-testid="fee-lines">
          <Section title="Fee lines and months" surface="boxed">
            {linesView}
          </Section>
        </div>
      )}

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
          <Section title="Discounts" surface="boxed">
            {discountsView}
          </Section>
        </div>
      )}

      <div className="grid gap-5">
        <div className="min-w-0" data-testid="payments">
          <Section title="Payments" surface="boxed">
            {ledger.length ? (
              <div className="overflow-x-auto">
                <table className={rawTable}>
                  <thead>
                    <tr>
                      <th className="text-left">Date</th>
                      <th className="text-left">Receipt no.</th>
                      <th className="text-left">Mode</th>
                      <th className="text-left">Reference</th>
                      <th className="text-left">Paid to</th>
                      <th className="text-right">Amount (AED)</th>
                      <th />
                    </tr>
                  </thead>
                  <tbody>
                    {ledger.map(({ p, m }) =>
                      p ? (
                        <Fragment key={p.id}>
                          <tr className="border-t" data-testid="payment">
                            <td className="py-2 px-3 whitespace-nowrap">
                              <DateText value={p.receivedOn} />
                            </td>
                            <td className="py-2 px-3 whitespace-nowrap">
                              {p.cancelled ? <s>{p.receiptNo}</s> : p.receiptNo}
                            </td>
                            <td className="py-2 px-3 whitespace-nowrap">
                              {p.cancelled ? (
                                <span className="text-muted-foreground">{MODE[p.mode]}</span>
                              ) : (
                                MODE[p.mode]
                              )}
                            </td>
                            <td className="py-2 px-3">
                              {p.cancelled ? (
                                <span className="text-muted-foreground">{p.reference || <Empty />}</span>
                              ) : (
                                p.reference || <Empty />
                              )}
                            </td>
                            <td className="py-2 px-3 whitespace-nowrap">
                              {(() => {
                                const paidTo = p.terms.map((t) => `Term ${t.term} ${formatMoney(t.amount)}`).join(", ");
                                return p.cancelled ? <span className="text-muted-foreground">{paidTo}</span> : paidTo;
                              })()}
                            </td>
                            <td className="py-2 px-3 text-right">
                              {p.cancelled ? (
                                <span className="text-muted-foreground">
                                  <Money value={p.amount} bare />
                                </span>
                              ) : (
                                <Money value={p.amount} bare />
                              )}
                            </td>
                            <td className="py-2 text-right whitespace-nowrap">
                              {p.documentId && (
                                // a plain link: a prefetch would count as a download (each serve is recorded)
                                <a
                                  href={`/api/documents/${p.documentId}?via=download`}
                                  className={buttonVariants({ variant: "link" })}
                                >
                                  PDF
                                </a>
                              )}
                              {canRefund && !p.cancelled && (
                                <Link
                                  href={`${back}?cancel=${p.id}`}
                                  className={`${buttonVariants({ variant: "danger", size: "sm" })} ml-3`}
                                  data-testid="cancel-receipt"
                                >
                                  Cancel
                                </Link>
                              )}
                            </td>
                          </tr>
                          {p.cancelled && (
                            <tr data-testid="cancelled-note">
                              <td colSpan={7} className="py-2 text-xs text-muted-foreground">
                                <div className="flex flex-wrap items-center gap-2">
                                  <MetaList>
                                    Cancelled
                                    {p.cancelled.creditNoteNo || "no credit note"}
                                    {p.cancelled.reason}
                                  </MetaList>
                                  {p.cancelled.creditNoteId && (
                                    <a
                                      href={`/api/documents/${p.cancelled.creditNoteId}?via=download`}
                                      className={buttonVariants({ variant: "link" })}
                                    >
                                      Credit note
                                    </a>
                                  )}
                                </div>
                              </td>
                            </tr>
                          )}
                        </Fragment>
                      ) : (
                        <tr
                          key={m!.id}
                          className="border-t"
                          data-testid={m!.kind === "refund" ? "refund-row" : "carry-row"}
                        >
                          <td className="py-2 px-3 whitespace-nowrap">
                            <DateText value={m!.on} />
                          </td>
                          <td className="py-2 px-3 whitespace-nowrap">
                            {m!.kind === "refund" ? m!.creditNoteNo : <Empty />}
                          </td>
                          <td className="py-2 px-3 whitespace-nowrap">
                            {m!.kind === "refund" ? MODE[m!.mode] : <Empty />}
                          </td>
                          <td className="py-2 px-3">{(m!.kind === "refund" && m!.reference) || <Empty />}</td>
                          <td className="py-2 px-3 whitespace-nowrap">
                            {m!.kind === "refund"
                              ? `Refund, Term ${m!.term}`
                              : m!.kind === "carry_out"
                                ? `Carried to Term ${m!.term + 1}`
                                : `Carried from Term ${m!.term - 1}`}
                          </td>
                          <td className="py-2 px-3 text-right">{signed(m!.amount)}</td>
                          <td className="py-2 text-right whitespace-nowrap">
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
                          </td>
                        </tr>
                      ),
                    )}
                    <tr className="border-t font-medium">
                      <td colSpan={5} className="py-2">
                        Paid this year
                      </td>
                      <td className="py-2 px-3 text-right">
                        <Money value={paidThisYear} bare />
                      </td>
                      <td />
                    </tr>
                  </tbody>
                </table>
              </div>
            ) : (
              <EmptyState>No payments yet.</EmptyState>
            )}
          </Section>
        </div>
        <div className="min-w-0" data-testid="activity">
          <Section title="Activity" surface="boxed">
            {activity.length ? (
              <ol className="grid gap-3 text-sm">
                {activity.map((a, i) => (
                  <li key={i}>
                    {a.text ? (
                      <p data-testid="fee-note">{a.text}</p>
                    ) : (
                      <div className="flex flex-wrap justify-between gap-2">
                        <span className="font-medium">{a.title ?? REASON_LABEL[a.reason ?? ""] ?? "Changed"}</span>
                        <span className="text-muted-foreground">
                          <MetaList>
                            {a.actorName ?? "System"}
                            <DateText value={a.at} />
                          </MetaList>
                        </span>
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
          </Section>
        </div>
      </div>
      {refundTerm && refundTerm.overpaid > 0 && (
        <Dialog title={`Refund for ${h.studentName}, Term ${refundTerm.n}`} closeHref={back}>
          <RefundForm
            enrolmentId={enrolmentId}
            term={refundTerm.n}
            overpaid={refundTerm.overpaid}
            today={today()}
            modes={Object.entries(MODE)}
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
        <Dialog title="Receipt" closeHref={`/fee-collection/${enrolmentId}`}>
          <p className="font-medium" data-testid="receipt-no">
            {shown.receiptNo}
          </p>
          <div className="text-sm">
            <MetaList>
              <Money value={shown.amount} />
              {MODE[shown.mode]}
              <DateText value={shown.receivedOn} />
            </MetaList>
          </div>
          <p className="mt-1 text-sm text-muted-foreground">
            Paid to {shown.terms.map((t) => `Term ${t.term} ${formatMoney(t.amount)}`).join(", ")}
          </p>
          <div className="mt-4 flex flex-wrap gap-2">
            <a
              href={`/api/documents/${shown.documentId}?via=print`}
              target="_blank"
              rel="noopener"
              className={buttonVariants()}
            >
              Print
            </a>
            <a
              href={`/api/documents/${shown.documentId}?via=download`}
              className={buttonVariants({ variant: "secondary" })}
            >
              Download
            </a>
          </div>
        </Dialog>
      )}
    </Page>
  );
}
