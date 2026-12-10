import { EmptyState } from "@/components/ui/empty-state";
import { TONE_BG, type ChartTone } from "@/components/ui/chart-tone";
import { compact } from "@/lib/charts";

export type Column = { label: string; value: number; text: string };

/**
 * Columns along a time axis (money by month). Each column carries a short figure above it (from 640 px; a phone has no room) and its label under it; the
 * full figures are in a table for a screen reader. A negative month stands at zero and says so in its figure. No data
 * (every value 0): the empty sentence.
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
    <div>
      <ol className="flex h-40 items-end gap-1" aria-hidden="true">
        {columns.map((c) => (
          <li key={c.label} className="flex h-full min-w-0 flex-1 flex-col justify-end text-center" data-column>
            <span className="tnum hidden text-xs text-muted-foreground sm:block">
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
          <li key={c.label} className="min-w-0 flex-1 text-center text-xs text-muted-foreground">
            {c.label}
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
