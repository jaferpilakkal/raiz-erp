import { Money } from "@/components/ui/money";
import { Table, type Column } from "@/components/ui/table";
import type { ReportRow } from "@/lib/books/reports";

/**
 * A statement in groups: a band with the group's name, its lines under it, its total, and what the whole comes to.
 * With `head` its columns are named: what the first one lists, then each of `columns`.
 */
export function Statement({
  label,
  rows,
  head,
  columns = ["Amount"],
  testId,
}: {
  label: string;
  rows: ReportRow[];
  head?: string;
  columns?: string[];
  testId?: string;
}) {
  // one column of amounts alone is money; beside words ("month open") it is not, or a phone writes AED before them
  const money = columns.length === 1 && !rows.some((r) => r.text);
  // a month each and their sum: a phone shows the sum, and the months once they are asked for
  const summed = columns.length > 2 && columns.at(-1) === "Total";
  const named = (r: ReportRow) => (r.small ? "text-xs text-muted-foreground" : r.group && !r.total ? "md:pl-5" : undefined); // prettier-ignore
  return (
    <Table
      label={label}
      testId={testId}
      hideHeader={!head}
      caption={money ? undefined : "Amounts in AED"}
      tiles={summed ? "Show each month" : undefined}
      rows={rows}
      rowId={(r) => r.label}
      group={(r) => r.group}
      sum={(r) => r.total}
      empty={null}
      columns={[
        { key: "label", header: head ?? "", cell: (r) => <span className={named(r)}>{r.label}</span> },
        ...columns.map((header, i): Column<ReportRow> => ({
          key: header,
          header,
          phone: !summed ? undefined : i === columns.length - 1 ? "end" : "more",
          type: money ? "fils" : "numeric",
          // a side or a column with nothing to say stays blank, as the outside accountant is used to
          cell: (r) => r.text?.[i] ?? (r.fils[i] !== null && <span className={r.small ? named(r) : undefined}><Money value={r.fils[i]} bare fils /></span>), // prettier-ignore
        })),
      ]}
    />
  );
}
