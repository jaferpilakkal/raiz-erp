import { EmptyState } from "@/components/ui/empty-state";
import { TONE_BG, TONE_STROKE, type ChartTone } from "@/components/ui/chart-tone";
import { percents, ringArcs } from "@/lib/charts";

export type RingSegment = { label: string; value: number; text?: string; tone: ChartTone };

/**
 * A ring of parts of one whole: its arcs, and beside it each part with its number and percent as text (the percents add
 * up to 100). `center` is the headline inside the ring. No data (the whole is 0): the empty sentence.
 */
export function ChartRing({
  label,
  segments,
  center,
  empty,
}: {
  label: string;
  segments: RingSegment[];
  center?: { value: string; note: string };
  empty: string;
}) {
  const values = segments.map((s) => s.value);
  if (!values.some((v) => v > 0)) return <EmptyState>{empty}</EmptyState>;
  const arcs = ringArcs(values);
  const pct = percents(values);
  return (
    <div className="flex flex-wrap items-center gap-x-6 gap-y-4">
      <div className="relative size-36 shrink-0" aria-hidden="true">
        <svg viewBox="0 0 42 42" className="size-full -rotate-90">
          <circle cx="21" cy="21" r="15.9155" fill="none" className="stroke-muted" strokeWidth="5" />
          {segments.map((s, i) =>
            arcs[i]!.length > 0 ? (
              <circle
                key={s.label}
                cx="21"
                cy="21"
                r="15.9155"
                fill="none"
                strokeWidth="5"
                className={TONE_STROKE[s.tone]}
                data-arc={arcs[i]!.length}
                strokeDasharray={`${arcs[i]!.length} ${100 - arcs[i]!.length}`}
                strokeDashoffset={-arcs[i]!.start}
              />
            ) : null,
          )}
        </svg>
        {center && (
          <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
            <span className="tnum text-lg font-semibold">{center.value}</span>
            <span className="text-xs text-muted-foreground">{center.note}</span>
          </div>
        )}
      </div>
      <dl className="grid min-w-48 flex-1 gap-2 text-sm" aria-label={label}>
        {segments.map((s, i) => (
          <div key={s.label} className="flex items-start justify-between gap-3">
            <dt className="flex items-center gap-2">
              <span className={`size-2 shrink-0 rounded-full ${TONE_BG[s.tone]}`} aria-hidden="true" />
              {s.label}
            </dt>
            <dd className="tnum whitespace-nowrap text-right font-semibold">
              {s.text ?? s.value}
              <span className="font-normal text-muted-foreground"> · {pct[i]}%</span>
            </dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
