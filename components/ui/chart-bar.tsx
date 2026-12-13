import Link from "next/link";
import type { ReactNode } from "react";
import { EmptyState } from "@/components/ui/empty-state";
import { Legend, TONE_BG, type ChartTone } from "@/components/ui/chart-tone";
import { percents, sharePercent } from "@/lib/charts";

export type BarItem = {
  label: ReactNode;
  value: number;
  /** the number as text; defaults to the plain count */
  text?: string;
  tone?: ChartTone;
  /** a bar that leads somewhere (the call list for a grade) */
  href?: string;
};

/**
 * Horizontal bars, one row each: the label and its number as text above a thin bar. A bar is as long as the percent
 * beside it says: `total` is what that percent is of (default: the rows' sum; a funnel passes its first row). `share`
 * off drops the percent, and the longest row then fills the width. No data (every value 0): the
 * empty sentence. Plain CSS, no script: the numbers are text, the bars only help the eye (`aria-hidden`).
 */
export function ChartBar({
  label,
  items,
  total,
  share = true,
  legend,
  empty,
}: {
  label: string;
  items: BarItem[];
  total?: number;
  share?: boolean;
  legend?: { tone: ChartTone; label: string }[];
  empty: string;
}) {
  if (!items.some((i) => i.value > 0)) return <EmptyState>{empty}</EmptyState>;
  const max = Math.max(...items.map((i) => i.value));
  const whole = total ?? items.reduce((s, i) => s + i.value, 0);
  // bars that split one whole add up to 100; bars against a given total (a funnel) are each their own share
  const split = total === undefined ? percents(items.map((i) => i.value)) : null;
  return (
    <div>
      {legend && <Legend items={legend} />}
      <ul className="grid gap-3" aria-label={label}>
        {items.map((i, n) => {
          const percent = split ? split[n] : sharePercent(i.value, whole);
          const width = i.value > 0 ? Math.max((i.value / (share ? whole : max)) * 100, 1) : 0;
          const name = i.href ? (
            <Link prefetch={false} href={i.href} className="underline-offset-2 hover:underline">
              {i.label}
            </Link>
          ) : (
            i.label
          );
          return (
            <li key={n} data-bar>
              <div className="flex justify-between gap-3 text-sm">
                <span className="min-w-0">{name}</span>
                <span className="tnum shrink-0 whitespace-nowrap font-semibold">
                  {i.text ?? i.value}
                  {share && <span className="font-normal text-muted-foreground"> · {percent}%</span>}
                </span>
              </div>
              <div className="mt-1 h-2 rounded-sm bg-muted" aria-hidden="true">
                <div className={`h-2 rounded-sm ${TONE_BG[i.tone ?? "purple"]}`} style={{ width: `${width}%` }} />
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
