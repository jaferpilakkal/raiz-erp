import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { Card, cardTable } from "@/components/Card";
import { StatusBadge } from "@/components/StatusBadge";
import { TermChip } from "@/components/StudentFind";
import { requireUser } from "@/lib/auth";
import { today } from "@/lib/db/applications";
import { studentFees } from "@/lib/db/collection";
import { REASON_LABEL } from "@/lib/db/review";
import { formatAed, formatDate, formatDateTime } from "@/lib/format";

const MONTHS = ["Apr", "May", "Jun", "Sep", "Oct", "Nov", "Dec", "Jan", "Feb", "Mar"];
const SPANS = [3, 4, 3]; // the months of Terms 1, 2 and 3
const TYPE = { new: "New admission", re_registration: "Re-registration" } as const;
const pill = "rounded-md bg-muted px-2 py-0.5 text-xs font-medium whitespace-nowrap";
const KPI = "grid content-start gap-2 rounded-xl border bg-card p-5";

/**
 * Fee collection › one student's fees (F2), read-only for now: the terms, the fee lines with their months, discounts,
 * payments and the activity. Collecting, the term statement and changes to the lines come in M12 and M13.
 */
export default async function StudentFeesPage({ params }: { params: Promise<{ enrolmentId: string }> }) {
  const { enrolmentId } = await params;
  const user = await requireUser();
  const id = z.uuid().safeParse(enrolmentId);
  const fees = id.success ? await studentFees(user, id.data, today()) : null;
  if (!fees) notFound();
  const { header: h, terms, year, lines, discounts, activity } = fees;

  return (
    <section className="grid gap-5">
      <div>
        <p className="text-sm font-medium text-muted-foreground">
          <Link href="/fee-collection" className="hover:underline">
            Fee collection
          </Link>{" "}
          › Students › {h.studentName}
        </p>
        <h1 className="text-2xl font-semibold sm:text-[1.625rem]">{h.studentName}</h1>
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <span className={pill}>{h.admissionNo}</span>
          <span className={pill}>{h.grade}</span>
          <span className={pill}>{h.institutionName}</span>
          <span className={pill}>AY {h.yearLabel}</span>
          <StatusBadge status={h.status} />
        </div>
        <p className="mt-3 text-sm text-muted-foreground">
          {h.fatherName ? `Father ${h.fatherName}${h.fatherPhone ? ` · ${h.fatherPhone}` : ""} · ` : ""}
          {TYPE[h.admissionType]} · Transport: {h.transportArea ?? "none"}
        </p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4" data-testid="terms">
        {terms.map((t) => (
          <div key={t.n} className={KPI} data-testid={`term-${t.n}`}>
            <p className="text-sm text-muted-foreground">
              Term {t.n} · {t.months}
            </p>
            <p className="text-2xl font-semibold">{formatAed(t.total)}</p>
            <dl className="grid grid-cols-2 gap-x-3 text-sm">
              <dt>Paid</dt>
              <dd className="text-right">{formatAed(t.paid)}</dd>
              {t.due ? (
                <>
                  <dt>Pending</dt>
                  <dd className="text-right font-medium">{formatAed(Math.max(t.total - t.paid, 0))}</dd>
                </>
              ) : (
                <>
                  <dt>Due from</dt>
                  <dd className="text-right">{formatDate(t.dueFrom)}</dd>
                </>
              )}
            </dl>
            <div>
              <TermChip state={t.state} />
            </div>
          </div>
        ))}
        <div className={`${KPI} bg-muted/40`} data-testid="year-box">
          <p className="text-sm text-muted-foreground">Year</p>
          <p className="text-2xl font-semibold">{formatAed(year.total)}</p>
          <dl className="grid grid-cols-2 gap-x-3 text-sm">
            <dt>Paid</dt>
            <dd className="text-right">{formatAed(year.paid)}</dd>
            <dt>Due now</dt>
            <dd className="text-right font-medium">{formatAed(year.dueNow)}</dd>
            <dt>Still to come</dt>
            <dd className="text-right">{formatAed(year.toCome)}</dd>
          </dl>
        </div>
      </div>

      <Card title="Fee lines and months" testId="fee-lines">
        <div className="overflow-x-auto">
          <table className={cardTable}>
            <thead>
              <tr>
                <th className="text-left">Particular</th>
                <th className="text-left">Charged</th>
                {MONTHS.map((m) => (
                  <th key={m} className="px-1.5 text-right">
                    {m}
                  </th>
                ))}
                <th className="text-right">Year</th>
              </tr>
            </thead>
            <tbody>
              {lines.map((l) => (
                <tr key={l.key} className="border-t" data-testid="fee-line">
                  <td className="py-1.5 pr-3">
                    {l.label}
                    {l.overridden && l.standardAmount !== null && (
                      <span className="ml-1.5 text-xs text-muted-foreground">
                        standard {formatAed(l.standardAmount)}
                      </span>
                    )}
                  </td>
                  <td className="py-1.5 pr-3 text-xs whitespace-nowrap text-muted-foreground">
                    {l.basis === "one_time"
                      ? `One-time · Term ${l.term}`
                      : l.kind === "tuition"
                        ? "Monthly"
                        : `Monthly · ${formatAed(l.amount)}`}
                  </td>
                  {l.basis === "one_time"
                    ? SPANS.map((span, i) => (
                        <td key={i} colSpan={span} className="px-1.5 text-center">
                          {l.term === i + 1 ? formatAed(l.amount) : ""}
                        </td>
                      ))
                    : l.figures.map((m, i) => (
                        <td key={i} className="px-1.5 text-right">
                          {m === null ? "" : formatAed(m)}
                        </td>
                      ))}
                  <td className="py-1.5 pl-3 text-right font-medium">{formatAed(l.annual)}</td>
                </tr>
              ))}
              <tr className="border-t font-medium">
                <td className="py-1.5">Term total</td>
                <td />
                {SPANS.map((span, i) => (
                  <td key={i} colSpan={span} className="px-1.5 text-center">
                    {formatAed(terms[i]!.total)}
                  </td>
                ))}
                <td className="py-1.5 pl-3 text-right">{formatAed(year.total)}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </Card>

      <Card title="Discounts" testId="discounts">
        {discounts.length ? (
          <ul className="grid gap-1 text-sm">
            {discounts.map((d) => (
              <li key={d.kind}>
                {d.name} discount:{" "}
                {[d.percent > 0 && `${d.percent}%`, d.flat > 0 && `AED ${formatAed(d.flat)}`]
                  .filter(Boolean)
                  .join(" + ")}{" "}
                on tuition fee
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-muted-foreground">No discounts.</p>
        )}
      </Card>

      <div className="grid gap-5 lg:grid-cols-2">
        <Card title="Payments" testId="payments">
          <p className="text-sm text-muted-foreground">No payments yet.</p>
        </Card>
        <Card title="Activity" testId="activity">
          {activity.length ? (
            <ol className="grid gap-3 text-sm">
              {activity.map((a, i) => (
                <li key={i}>
                  <div className="flex flex-wrap justify-between gap-2">
                    <span className="font-medium">{a.title ?? REASON_LABEL[a.reason ?? ""] ?? "Changed"}</span>
                    <span className="text-muted-foreground">
                      {a.actorName ?? "System"} · {formatDateTime(a.at)}
                    </span>
                  </div>
                  {a.changes.map((c) => (
                    <p key={c.label} className="text-muted-foreground">
                      {c.label}: <s>{c.from}</s> → {c.to}
                    </p>
                  ))}
                </li>
              ))}
            </ol>
          ) : (
            <p className="text-sm text-muted-foreground">No activity yet.</p>
          )}
        </Card>
      </div>
    </section>
  );
}
