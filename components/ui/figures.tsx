import type { ReactNode } from "react";
import { Money } from "@/components/ui/money";

/** Label and value pairs under a figure: the label left, the value right. */
export const PAIRS = "grid grid-cols-[1fr_auto] gap-x-3 gap-y-1 text-sm [&_dd]:text-right";
// min-w-fit: the tile is never narrower than its number, so a long one takes the row
const BIG = "text-2xl font-semibold tracking-tight whitespace-nowrap max-md:min-w-fit max-md:text-xl";

/**
 * Up to four figures in a row, told apart by lines and not by boxes (ADR-044). Holds `Figure`s and an `OwedTile`. On a
 * phone, where no line can stand between two rows, each is a pale tile, two to a row (ADR-062); one without a
 * neighbour, or with a longer number than half a phone holds, takes the row.
 */
export function Figures({ children, testId }: { children: ReactNode; testId?: string }) {
  return (
    <div
      className="gap-3 max-md:flex max-md:flex-wrap max-md:*:flex-[1_1_40%] md:grid md:grid-cols-2 md:gap-x-0 md:gap-y-6 lg:grid-cols-4"
      data-testid={testId}
    >
      {children}
    </div>
  );
}

/** One figure: what it is (with its status at the end of that line), the number, then whatever explains it. */
export function Figure({
  label,
  status,
  value,
  children,
  testId,
}: {
  label: ReactNode;
  status?: ReactNode;
  value: ReactNode;
  children?: ReactNode;
  testId?: string;
}) {
  return (
    <div
      data-testid={testId}
      className="grid content-start gap-1 border-border py-1 md:min-w-0 max-md:rounded-lg max-md:border max-md:bg-muted max-md:p-3 md:border-l md:px-5 md:max-lg:odd:border-l-0 md:max-lg:odd:pl-0 lg:first:border-l-0 lg:first:pl-0 md:[[data-owed]+&]:border-l-0"
    >
      <div className="flex flex-wrap items-center justify-between gap-x-3 text-sm text-muted-foreground">
        {label}
        {status}
      </div>
      <p data-value className={BIG}>
        {value}
      </p>
      {children}
    </div>
  );
}

/**
 * What is owed today. The one deep purple tile on a page, and never used for anything else (ADR-044): whoever has
 * learnt it on one screen finds the same figure, under the same name, on the next.
 */
export function OwedTile({
  value,
  valueTestId,
  testId,
  children,
}: {
  value: number;
  valueTestId?: string;
  testId?: string;
  children?: ReactNode;
}) {
  return (
    <div
      data-owed
      data-testid={testId}
      className="grid min-w-0 content-start gap-1 rounded-lg bg-brand-deep px-5 py-4 max-md:order-first max-md:px-4 text-sm text-white [--ring:var(--sidebar-ring)] [&_a]:text-white [&_dt]:text-sidebar-foreground"
    >
      <p className="text-sidebar-foreground">Pending now</p>
      <p data-value data-testid={valueTestId} className={BIG}>
        <Money value={value} />
      </p>
      {children}
    </div>
  );
}

/** How much of `total` is paid, as a thin bar. The numbers beside it say the same, so it is hidden from a screen reader. */
export function Meter({ value, total }: { value: number; total: number }) {
  const share = total > 0 ? Math.min(100, (value / total) * 100) : 0;
  return (
    <div aria-hidden="true" className="my-1 h-1.5 overflow-hidden rounded-full bg-accent">
      <div className="h-full rounded-full bg-status-success-dot" style={{ width: `${share}%` }} />
    </div>
  );
}
