import { Money } from "@/components/ui/money";
import type { ReportRow } from "@/lib/books/reports";

const amounts = (r: ReportRow) =>
  r.fils.map((f, n) => (
    <td key={n} className="px-3 text-right">
      <Money value={f} bare fils />
    </td>
  ));

/** A statement in groups: a band with the group's name, its lines under it, its total. A row that is a `total` ends a group. */
export function Statement({ label, rows }: { label: string; rows: ReportRow[] }) {
  const groups: { lines: ReportRow[]; total: ReportRow }[] = [];
  let lines: ReportRow[] = [];
  for (const r of rows)
    if (r.total) {
      groups.push({ lines, total: r });
      lines = [];
    } else lines.push(r);
  return (
    <table aria-label={label} className="w-full text-sm [&_td]:h-9">
      {groups.map((g) => (
        <tbody key={g.total.label}>
          <tr className="bg-accent">
            <th colSpan={1 + g.total.fils.length} scope="rowgroup" className="h-9 px-3 text-left">
              <span className="text-sm font-semibold text-brand-deep">{g.total.label}</span>
            </th>
          </tr>
          {g.lines.map((r) => (
            <tr key={r.label} className="border-b border-border/60">
              <td className="pr-3 pl-8">{r.label}</td>
              {amounts(r)}
            </tr>
          ))}
          <tr className="font-semibold">
            <td className="px-3">Total {g.total.label.toLowerCase()}</td>
            {amounts(g.total)}
          </tr>
        </tbody>
      ))}
    </table>
  );
}
