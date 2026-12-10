import type { ReactNode } from "react";

/** The box a chart sits in on a dashboard: a title (a noun), an optional one-line note, the chart, an optional link row. */
export function ChartCard({
  title,
  note,
  footer,
  className = "",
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
    <section className={`flex flex-col rounded-lg border bg-card ${className}`.trim()} data-testid={testId}>
      <h2 className="px-4 pt-3 text-base font-semibold">{title}</h2>
      {note && <p className="px-4 text-xs text-muted-foreground">{note}</p>}
      <div className="grow px-4 py-3">{children}</div>
      {footer && <div className="border-t px-4 py-3 text-sm">{footer}</div>}
    </section>
  );
}
