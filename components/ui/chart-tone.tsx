/** The colours a chart may use, as the design system's tokens: status dots for meaning, brand for an institution. */
export type ChartTone = "purple" | "green" | "success" | "warning" | "danger" | "info" | "neutral";

/** Written out whole, so Tailwind finds each class. */
export const TONE_BG: Record<ChartTone, string> = {
  purple: "bg-brand-purple",
  green: "bg-brand-green",
  success: "bg-status-success-dot",
  warning: "bg-status-warning-dot",
  danger: "bg-status-danger-dot",
  info: "bg-status-info-dot",
  neutral: "bg-status-neutral-dot",
};
export const TONE_STROKE: Record<ChartTone, string> = {
  purple: "stroke-brand-purple",
  green: "stroke-brand-green",
  success: "stroke-status-success-dot",
  warning: "stroke-status-warning-dot",
  danger: "stroke-status-danger-dot",
  info: "stroke-status-info-dot",
  neutral: "stroke-status-neutral-dot",
};

/** A legend: a dot and a word, so no meaning rests on colour alone. */
export function Legend({ items }: { items: { tone: ChartTone; label: string }[] }) {
  return (
    <ul className="mb-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground" aria-label="Legend">
      {items.map((i) => (
        <li key={i.label} className="flex items-center gap-2">
          <span className={`size-2 rounded-full ${TONE_BG[i.tone]}`} aria-hidden="true" />
          {i.label}
        </li>
      ))}
    </ul>
  );
}
