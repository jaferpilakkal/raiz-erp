import { Closing } from "@/components/books/SheetTable";
import { DateText } from "@/components/ui/date-text";
import { Money } from "@/components/ui/money";
import { Section } from "@/components/ui/section";
import { Table } from "@/components/ui/table";
import type { FeesDue as Of } from "@/lib/db/books/fees-due";

const sum = (terms: readonly number[]) => terms.reduce((a, b) => a + b, 0);

/** What an academic year bills by fee and term, what was collected of it by the day, and what is due. */
export function FeesDue({ of, on }: { of: Of; on: string }) {
  const billed = [0, 1, 2].map((t) => sum(of.types.map((f) => f.terms[t]!)));
  const due = billed.map((b, t) => b - of.collected[t]!);
  const current = Math.max(of.due.findLastIndex((day) => day <= on), 0); // prettier-ignore
  const closing = (aed: number) => (
    <Closing>
      <Money value={aed} bare />
    </Closing>
  );
  return (
    <Section title="Fees due" hint={<span className="text-sm text-muted-foreground">{of.year}</span>}>
      <Table
        label="Fees due"
        testId="fees-due"
        caption="Amounts in AED"
        rows={[
          ...of.types.map((f) => ({ name: f.label, terms: f.terms as number[], sum: false })),
          { name: "Total fees", terms: billed, sum: true },
          { name: "Collected", terms: of.collected as number[], sum: true },
        ]}
        rowId={(r) => r.name}
        empty={null}
        columns={[
          {
            key: "fee",
            header: "Fee",
            phone: "title",
            cell: (r) => <span className={r.sum ? "font-semibold" : ""}>{r.name}</span>,
          },
          ...[0, 1, 2].map((t) => ({
            key: `t${t}`,
            header: `Term ${t + 1}`,
            sub: <DateText value={of.due[t]!} />,
            type: "numeric" as const,
            shaded: t === current,
            cell: (r: { terms: number[]; sum: boolean }) => (
              <span className={r.sum ? "font-semibold" : ""}>
                <Money value={r.terms[t] || (r.sum ? 0 : null)} bare />
              </span>
            ),
          })),
          {
            key: "year",
            header: "Full year",
            type: "numeric",
            phone: "end",
            cell: (r) => (
              <span className="font-semibold">
                <Money value={sum(r.terms)} bare />
              </span>
            ),
          },
        ]}
        totals={{
          fee: <Closing>Due</Closing>,
          ...Object.fromEntries(due.map((d, t) => [`t${t}`, closing(d)])),
          year: closing(sum(due)),
        }}
      />
    </Section>
  );
}
