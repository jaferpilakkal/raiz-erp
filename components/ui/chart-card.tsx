import type { ReactNode } from "react";
import { Section } from "@/components/ui/section";

/** A chart's part of a dashboard: a title (a noun), an optional short note beside it, the chart, an optional link row. */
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
    <Section
      title={title}
      hint={note && <span className="text-xs text-muted-foreground">{note}</span>}
      className={className}
      testId={testId}
    >
      {children}
      {footer && <div className="pt-3 text-sm">{footer}</div>}
    </Section>
  );
}
