import { notFound } from "next/navigation";
import { DateField } from "@/components/ui/date-field";
import { Select } from "@/components/ui/select";
import { PickerForm } from "@/components/PickerForm";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { DateText } from "@/components/ui/date-text";
import { Empty } from "@/components/ui/empty";
import { Money } from "@/components/ui/money";
import { EmptyState } from "@/components/ui/empty-state";
import { requireUser } from "@/lib/auth";
import { can } from "@/lib/authz";
import { today } from "@/lib/db/applications";
import { MODE_LABEL, PAYMENT_MODES, paymentsLog, termsLabel } from "@/lib/db/payments";
import { formatClass } from "@/lib/format";
import { parsePaymentsFilters } from "@/lib/validators/payments";

/** Fee collection › Payments log (F6): From, To, Mode, Taken by as URL parameters, totals by mode, the table, Export CSV. */
export default async function PaymentsLogPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const user = await requireUser();
  if (!can[user.role].has("payment.log")) notFound();
  const f = parsePaymentsFilters(await searchParams, today());
  const { rows, totals, takers } = await paymentsLog(user, f);
  const qs = new URLSearchParams({ from: f.from, to: f.to });
  if (f.mode) qs.set("mode", f.mode);
  if (f.takenBy) qs.set("by", f.takenBy);

  return (
    <section className="grid gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-sm font-medium text-muted-foreground">Fee collection</p>
          <h1 className="text-2xl font-semibold sm:text-[1.625rem]">Payments log</h1>
        </div>
        <a
          href={`/api/fee-collection/payments/export?${qs}`}
          className={buttonVariants({ variant: "secondary" })}
          data-testid="export"
        >
          Export CSV
        </a>
      </div>
      <PickerForm className="flex flex-wrap items-center gap-2" role="search">
        <label className="flex items-center gap-2 text-sm">
          From
          <DateField className="w-auto" name="from" defaultValue={f.from} max={f.to} />
        </label>
        <label className="flex items-center gap-2 text-sm">
          To
          <DateField className="w-auto" name="to" defaultValue={f.to} min={f.from} />
        </label>
        <Select className="w-auto" name="mode" defaultValue={f.mode ?? ""} aria-label="Mode">
          <option value="">Mode · all</option>
          {PAYMENT_MODES.map((m) => (
            <option key={m} value={m}>
              {MODE_LABEL[m]}
            </option>
          ))}
        </Select>
        <Select className="w-auto" name="by" defaultValue={f.takenBy ?? ""} aria-label="Taken by">
          <option value="">Taken by · all</option>
          {takers.map((t) => (
            <option key={t.id} value={t.id}>
              {t.name}
            </option>
          ))}
        </Select>
      </PickerForm>

      <dl className="flex flex-wrap gap-3" data-testid="payments-totals">
        {PAYMENT_MODES.map((m) => (
          <div key={m} className="min-w-28 rounded-xl border bg-card px-4 py-2">
            <dt className="text-xs text-muted-foreground">{MODE_LABEL[m]}</dt>
            <dd className="font-semibold">
              <Money value={totals.byMode[m]} />
            </dd>
          </div>
        ))}
        <div className="min-w-28 rounded-xl border bg-card px-4 py-2">
          <dt className="text-xs text-muted-foreground">Total in</dt>
          <dd className="font-semibold">
            <Money value={totals.total} />
          </dd>
          <dd className="text-xs text-muted-foreground">
            refunds <Money value={totals.refunds} />
          </dd>
        </div>
      </dl>

      <div className="relative min-w-0 overflow-x-auto rounded-xl border bg-card">
        <table className="w-full text-sm [&_td]:px-2.5 [&_th]:px-2.5" data-testid="payments-log">
          <thead>
            <tr>
              <th>Date</th>
              <th>No.</th>
              <th>Student</th>
              <th>Adm. no.</th>
              <th>Grade · div.</th>
              <th>For</th>
              <th>Mode</th>
              <th>Reference</th>
              <th className="text-right">Amount (AED)</th>
              <th>Taken by</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.key} className={`border-t ${r.cancelled ? "text-muted-foreground line-through" : ""}`}>
                <td className="whitespace-nowrap">
                  <DateText value={r.date} />
                </td>
                <td className="whitespace-nowrap">{r.no}</td>
                {r.kind === "cancellation" ? (
                  <td colSpan={5}>
                    <Badge role="neutral">Cancelled</Badge> {r.note?.replace(/^Cancelled · /, "")}
                  </td>
                ) : (
                  <>
                    <td className="font-medium">{r.studentName}</td>
                    <td className="whitespace-nowrap">{r.admissionNo}</td>
                    <td className="whitespace-nowrap">{formatClass(r.grade)}</td>
                    <td className="whitespace-nowrap">{r.terms.length ? termsLabel(r.terms) : <Empty />}</td>
                    <td className="whitespace-nowrap">{MODE_LABEL[r.mode]}</td>
                  </>
                )}
                {r.kind === "cancellation" ? <td /> : <td>{r.reference || <Empty />}</td>}
                <td className="text-right font-medium">
                  {r.amount === null ? (
                    ""
                  ) : (
                    <>
                      {r.amount < 0 ? "−" : ""}
                      <Money value={Math.abs(r.amount)} bare />
                    </>
                  )}
                </td>
                <td>{r.takenBy}</td>
              </tr>
            ))}
            {!rows.length && (
              <tr>
                <td colSpan={10}>
                  <EmptyState centered>Nothing in this period.</EmptyState>
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}
