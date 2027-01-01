import { EmptyState } from "@/components/ui/empty-state";
import { Legend, TONE_BG, type ChartTone } from "@/components/ui/chart-tone";
import { compact } from "@/lib/charts";

export type Column = {
  label: string;
  /** The whole name, for the table a screen reader gets, when the label under a column is cut ("7"). */
  name?: string;
  value: number;
  text: string;
  /** The label while the chart is narrow (a column is then about 20 px): a month's initial. */
  short?: string;
  /** Two columns wide: a label of two words ("Before Apr"). */
  wide?: boolean;
  /** An institution's colour; the page then passes a `legend`. */
  tone?: ChartTone;
  /** A second bar beside the first (a month's income and its expenses); the page passes a `legend`, and `head` has three. */
  second?: { value: number; text: string; tone: ChartTone };
};

// capped, so that a chart with one or two columns is not a slab
const width = (c: Column) => (c.wide ? "max-w-32 flex-[2]" : "max-w-16 flex-1");

/**
 * Columns in an order that means something (money by month, students by grade), sized by the chart's own width, not the
 * window's (two charts share a row at 1024 px, where each is as narrow as on a phone). Under 26rem the labels are the
 * short ones; from 26rem the full ones; from 31rem a short figure stands above each column too ("88.8k" needs 32 px and
 * a column is then 32 px with 4 px between); figures of three signs at most (students by grade) fit at any width and
 * always stand there. So nothing runs into its neighbour. The full figures are in a table for a screen reader. A negative month stands at zero and says so in its figure. No data (every value 0): the empty
 * sentence.
 */
export function ChartColumns({
  label,
  columns,
  head = ["Month", "Amount"],
  legend,
  empty,
}: {
  label: string;
  columns: Column[];
  /** The two headers of the table a screen reader gets. */
  head?: [string, string, string?];
  legend?: { tone: ChartTone; label: string }[];
  empty: string;
}) {
  if (!columns.some((c) => c.value !== 0 || c.second?.value)) return <EmptyState>{empty}</EmptyState>;
  const max = Math.max(...columns.flatMap((c) => [c.value, c.second?.value ?? 0]), 1);
  const figure = columns.every((c) => compact(c.value).length <= 3) ? "" : "hidden @min-[31rem]:block";
  return (
    // relative and clipped: the hidden table is as long as its rows and would make the page longer than it is
    <div className="@container relative overflow-clip">
      {legend && <Legend items={legend} />}
      <ol className="flex h-40 items-end gap-1" aria-hidden="true">
        {columns.map((c) => (
          <li
            key={c.name ?? c.label}
            className={`flex h-full min-w-0 ${width(c)} flex-col justify-end text-center`}
            data-column
          >
            <span className={`tnum text-xs text-muted-foreground ${figure}`}>
              {c.value === 0 ? "" : compact(c.value)}
              {c.second && <span className="block">{c.second.value === 0 ? "" : compact(c.second.value)}</span>}
            </span>
            <span className={`mt-1 flex items-end gap-0.5 ${c.second ? "h-[70%]" : "h-4/5"}`}>
              {[{ value: c.value, tone: c.tone ?? "purple" }, ...(c.second ? [c.second] : [])].map((b, i) => (
                <span
                  key={i}
                  className={`block w-full rounded-t-sm ${TONE_BG[b.tone]}`}
                  style={{ height: `${b.value > 0 ? Math.max((b.value / max) * 100, 2.5) : 0}%` }}
                />
              ))}
            </span>
          </li>
        ))}
      </ol>
      <ol className="flex gap-1 border-t pt-1" aria-hidden="true">
        {columns.map((c) => (
          <li
            key={c.name ?? c.label}
            className={`min-w-0 ${width(c)} text-center text-xs text-muted-foreground`}
            data-axis-label
          >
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
            <th scope="col">{head[0]}</th>
            <th scope="col">{head[1]}</th>
            {head[2] && <th scope="col">{head[2]}</th>}
          </tr>
        </thead>
        <tbody>
          {columns.map((c) => (
            <tr key={c.name ?? c.label}>
              <th scope="row">{c.name ?? c.label}</th>
              <td>{c.text}</td>
              {c.second && <td>{c.second.text}</td>}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
