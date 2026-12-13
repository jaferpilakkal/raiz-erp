import type { ReactNode } from "react";
import { Section } from "@/components/ui/section";

/** A chart's part of a dashboard: a title (a noun), an optional short note under it, the chart, an optional link row. */
export function ChartCard({
  title,
  note,
  footer,
  className,
  testId,
  children,
}: {
  title: string;
  note?: ReactNode;
  footer?: ReactNode;
  className?: string;
  testId?: string;
  children: ReactNode;
}) {
  return (
    <Section title={title} className={className} testId={testId}>
      {note && <p className="-mt-2 pb-3 text-xs text-muted-foreground">{note}</p>}
      {children}
      {footer && <div className="pt-3 text-sm">{footer}</div>}
    </Section>
  );
}
