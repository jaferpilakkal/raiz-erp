import { EmptyState } from "@/components/ui/empty-state";
import { TONE_BG, type ChartTone } from "@/components/ui/chart-tone";
import { compact } from "@/lib/charts";

export type Column = {
  label: string;
  value: number;
  text: string;
  /** The label while the chart is narrow (a column is then about 20 px): a month's initial. */
  short?: string;
  /** Two columns wide: a label of two words ("Before Apr"). */
  wide?: boolean;
};

const width = (c: Column) => (c.wide ? "flex-[2]" : "flex-1");

/**
 * Columns along a time axis (money by month), sized by the chart's own width, not the window's (two charts share a
 * row at 1024 px, where each is as narrow as on a phone). Under 26rem the labels are the short ones; from 26rem the
 * full ones; from 31rem a short figure stands above each column too ("88.8k" needs 32 px and a column is then 32 px
 * with 4 px between). So nothing runs into its neighbour. The full figures are in a table for a screen reader. A
 * negative month stands at zero and says so in its figure. No data (every value 0): the empty sentence.
 */
export function ChartColumns({
  label,
  columns,
  tone = "purple",
  empty,
}: {
  label: string;
  columns: Column[];
  tone?: ChartTone;
  empty: string;
}) {
  if (!columns.some((c) => c.value !== 0)) return <EmptyState>{empty}</EmptyState>;
  const max = Math.max(...columns.map((c) => c.value), 1);
  return (
    <div className="@container">
      <ol className="flex h-40 items-end gap-1" aria-hidden="true">
        {columns.map((c) => (
          <li key={c.label} className={`flex h-full min-w-0 ${width(c)} flex-col justify-end text-center`} data-column>
            <span className="tnum hidden text-xs text-muted-foreground @min-[31rem]:block">
              {c.value === 0 ? "" : compact(c.value)}
            </span>
            <span
              className={`mt-1 block w-full rounded-t-sm ${TONE_BG[tone]}`}
              style={{ height: `${c.value > 0 ? Math.max((c.value / max) * 80, 2) : 0}%` }}
            />
          </li>
        ))}
      </ol>
      <ol className="flex gap-1 border-t pt-1" aria-hidden="true">
        {columns.map((c) => (
          <li key={c.label} className={`min-w-0 ${width(c)} text-center text-xs text-muted-foreground`} data-axis-label>
            {c.short === undefined ? (
              c.label
            ) : (
              <>
                <span className="@min-[26rem]:hidden">{c.short}</span>
                <span className="hidden @min-[26rem]:inline">{c.label}</span>
              </>
            )}
          </li>
        ))}
      </ol>
      <table className="sr-only">
        <caption>{label}</caption>
        <thead>
          <tr>
            <th scope="col">Month</th>
            <th scope="col">Amount</th>
          </tr>
        </thead>
        <tbody>
          {columns.map((c) => (
            <tr key={c.label}>
              <th scope="row">{c.label}</th>
              <td>{c.text}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
