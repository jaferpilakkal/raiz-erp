import { EmptyState } from "@/components/ui/empty-state";
import { TONE_BG, type ChartTone } from "@/components/ui/chart-tone";
import { percents } from "@/lib/charts";

export type SharePart = { label: string; value: number; text?: string; tone: ChartTone };

/**
 * The parts of one whole as one wide bar, and under it each part with its number and percent as text (the percents add
 * up to 100). No data (the whole is 0): the empty sentence.
 */
export function ChartShare({ label, parts, empty }: { label: string; parts: SharePart[]; empty: string }) {
  const values = parts.map((p) => p.value);
  if (!values.some((v) => v > 0)) return <EmptyState>{empty}</EmptyState>;
  const pct = percents(values);
  return (
    <div>
      <div className="flex h-7 gap-0.5 overflow-hidden rounded-md" aria-hidden="true">
        {parts.map((p) =>
          p.value > 0 ? (
            <div
              key={p.label}
              data-part
              className={`min-w-1 basis-0 ${TONE_BG[p.tone]}`}
              style={{ flexGrow: p.value }}
            />
          ) : null,
        )}
      </div>
      <dl className="mt-3 flex flex-wrap gap-x-8 gap-y-2 text-sm" aria-label={label}>
        {parts.map((p, i) => (
          <div key={p.label} className="flex flex-wrap items-center gap-x-2">
            <dt className="flex items-center gap-2 text-muted-foreground">
              <span className={`size-2.5 shrink-0 rounded-xs ${TONE_BG[p.tone]}`} aria-hidden="true" />
              {p.label}
            </dt>
            <dd className="tnum font-semibold whitespace-nowrap">
              {p.text ?? p.value}
              <span className="font-normal text-muted-foreground"> · {pct[i]}%</span>
            </dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
