import { notFound } from "next/navigation";
import { Paper, PaperTable, PaperTransactions } from "../accounts-paper";
import { Signed } from "@/components/books/SheetTable";
import { Money } from "@/components/ui/money";
import { requireUser } from "@/lib/auth";
import { sidesOf } from "@/lib/books/reports";
import { shown, total, type Cols } from "@/lib/books/sheet";
import { signedUrl } from "@/lib/documents/read";
import { formatDate, formatMonth } from "@/lib/format";
import { parseSheetQuery } from "@/lib/validators/books";
import { printSheet } from "@/lib/workflows/books/print";

export const metadata = { title: "Accounts sheet" };
const money = (fils: number | null) => <Money value={fils} bare fils />;
const sum = (terms: readonly number[]) => terms.reduce((a, b) => a + b, 0);

/**
 * Print at the top of the Accounts dashboard: the whole sheet of a day, month, quarter, term or year, whatever the
 * filter of its transactions shows. The parts stand in the screen's order.
 */
export default async function PrintSheetPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const [user, q] = await Promise.all([requireUser(), searchParams]);
  const { by, on } = parseSheetQuery(q);
  const p = await printSheet(user, { institutionId: String(q.institution), by, on });
  if (!p) notFound();
  const { period, sheet: s, listed, parts, fees } = p;
  const moved = (name: string, cols: Cols) => [name, ...[...cols, total(cols)].map((f, i) => <Signed key={i} value={f} />)]; // prettier-ignore
  const balance = (name: string, cols: Cols) => [name, ...[...cols, total(cols)].map(money)];
  const result = s.result && sidesOf(s.result);
  const billed = fees && [0, 1, 2].map((t) => sum(fees.types.map((f) => f.terms[t]!)));
  const aed = (name: string, terms: readonly number[]) => [name, ...[...terms, sum(terms)].map((a, i) => <Money key={i} value={a} bare />)]; // prettier-ignore
  const daily = period.by === "month";
  return (
    <Paper
      logo={await signedUrl("institution-assets", p.of.logoPath)}
      institution={p.of.name}
      title={`${period.title}, ${period.label}`}
      closed={s.closed}
      closedBy={p.closedBy}
    >
      <PaperTable
        head={["", "Cash", "Bank", "Pending settlement", "Total"]}
        right={1}
        rows={[
          balance("Opening balance", s.opening),
          moved("Income", s.rows.income),
          moved("Expenses", s.rows.expenses),
          moved("Other transactions", s.rows.other),
          moved("Transfers", s.rows.transfers),
        ]}
        total={balance("Closing balance", s.closing)}
      />
      {period.by === "day" && <PaperTransactions title="Transactions" list={shown(listed)} />}
      {result && (
        <section className="grid gap-1">
          <div className="grid break-inside-avoid grid-cols-2 items-start gap-6">
            {(["income", "expenses"] as const).map((side) => (
              <PaperTable
                key={side}
                title={side === "income" ? "Income" : "Expenses"}
                right={1}
                rows={result[side].slice(0, -1).map((r) => [r.label, money(r.fils[0]!)])}
                total={[`Total ${side}`, money(result[side].at(-1)!.fils[0]!)]}
              />
            ))}
          </div>
          <p className="flex justify-between border-y-2 border-primary py-1 text-sm font-semibold text-brand-deep">
            <span>{result.net < 0 ? "Net loss" : "Net profit"}</span>
            {money(result.net)}
          </p>
        </section>
      )}
      {period.by !== "day" && (
        <PaperTable
          title={daily ? "Daily summary" : "Monthly summary"}
          head={[daily ? "Date" : "Month", "Status", "Opening", "Income", "Expenses", "Other transactions", "Closing"]}
          right={2}
          rows={s.parts.map((x) => [
            daily ? formatDate(x.key) : formatMonth(x.key),
            x.closed ? "Closed" : "Open",
            ...[x.opening, x.income, x.expenses, x.other, x.closing].map(money),
          ])}
          total={["Total", "", ...[total(s.opening), total(s.rows.income), 0 - total(s.rows.expenses), total(s.rows.other), total(s.closing)].map(money)]} // prettier-ignore
        />
      )}
      <section className="break-inside-avoid">
        <h2 className="pb-0.5 text-sm font-semibold text-primary">Account balances</h2>
        <div className="grid grid-cols-3 items-start gap-6">
          {(
            [
              ["Cash", parts.cash],
              ["Bank", parts.bank],
              ["Pending settlement", parts.pending],
            ] as const
          ).map(([name, lines], n) => (
            <PaperTable
              key={name}
              right={1}
              rows={lines.filter((l, i) => l.fils || !i || n === 2).map((l) => [l.label, money(l.fils)])}
              total={[name, money(s.closing[n]!)]}
            />
          ))}
        </div>
      </section>
      <div className="grid break-inside-avoid grid-cols-[3fr_2fr] items-start gap-6">
        {fees && billed && (
          <PaperTable
            title={`Fees due, ${fees.year}`}
            head={["Fee", "Term 1", "Term 2", "Term 3", "Full year"]}
            right={1}
            rows={[
              ...fees.types.map((f) => aed(f.label, f.terms)),
              aed("Total fees", billed),
              aed("Collected", fees.collected),
            ]}
            strong={2}
            total={aed(
              "Due",
              billed.map((b, t) => b - fees.collected[t]!),
            )}
          />
        )}
        <PaperTable
          title="Income by payment mode"
          head={["Mode", "Count", "Amount"]}
          right={1}
          rows={s.modes.map((m) => [m.mode, m.count, money(m.fils)])}
          total={["Total", sum(s.modes.map((m) => m.count)), money(sum(s.modes.map((m) => m.fils)))]}
        />
      </div>
    </Paper>
  );
}
