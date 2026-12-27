import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import { Money } from "@/components/ui/money";
import type { Role } from "@/components/ui/status-roles";

/** Label and value pairs under a figure: the label left, the value right. */
export const PAIRS = "grid grid-cols-[1fr_auto] gap-x-3 gap-y-1 text-sm [&_dd]:text-right";
// min-w-fit: the tile is never narrower than its number, so a long one takes the row
const BIG = "text-2xl font-semibold tracking-tight whitespace-nowrap max-md:min-w-fit";

/**
 * Up to four figures in a row, told apart by lines and not by boxes (ADR-044). Holds `Figure`s and an `OwedTile`. On a
 * phone, where no line can stand between two rows, each is a tile, two to a row (ADR-062); one without a neighbour, or
 * with a longer number than half a phone holds, takes the row; `stack` gives each one the row, for figures that say
 * more than a number. `Section` holds them `bare`.
 */
export function Figures({ children, stack, testId }: { children: ReactNode; stack?: boolean; testId?: string }) {
  return (
    <div
      className={`gap-3 max-md:flex max-md:flex-wrap ${stack ? "max-md:*:basis-full" : "max-md:*:flex-[1_1_40%]"} md:grid md:grid-cols-2 md:gap-x-0 md:gap-y-6 lg:grid-cols-4`}
      data-testid={testId}
    >
      {children}
    </div>
  );
}

// a phone's tile: white, or tinted by what the figure means, with its label in that colour (ADR-064)
const TINT: Record<Role, string> = {
  neutral: "max-md:bg-(--soft)",
  info: "max-md:bg-status-info-soft",
  warning: "max-md:bg-status-warning-soft",
  success: "max-md:bg-status-success-soft",
  danger: "max-md:bg-status-danger-soft",
};
const INK: Record<Role, string> = {
  neutral: "",
  info: "max-md:text-status-info-text",
  warning: "max-md:text-status-warning-text",
  success: "max-md:text-status-success-text",
  danger: "max-md:text-status-danger-text",
};

/**
 * One figure: what it is (with its status at the end of that line), the number, then whatever explains it. `icon` and
 * `tone` are a phone's alone, where they tell one tile from the next at a glance: `tone` is a status role, for a figure
 * that means one (what waits is `warning`, what is done `success`).
 */
export function Figure({
  icon: Icon,
  tone = "neutral",
  label,
  status,
  value,
  children,
  testId,
}: {
  icon?: LucideIcon;
  tone?: Role;
  label: ReactNode;
  status?: ReactNode;
  value: ReactNode;
  children?: ReactNode;
  testId?: string;
}) {
  return (
    <div
      data-testid={testId}
      className={`grid content-start gap-1 border-border py-1 md:min-w-0 max-md:rounded-lg max-md:p-4 md:border-l md:px-5 md:max-lg:odd:border-l-0 md:max-lg:odd:pl-0 lg:first:border-l-0 lg:first:pl-0 md:[[data-owed]+&]:border-l-0 ${TINT[tone]}`}
    >
      {Icon && <Icon aria-hidden="true" className={`mb-1 size-6 text-primary md:hidden ${INK[tone]}`} />}
      <div className={`flex flex-wrap items-center justify-between gap-x-3 text-sm text-muted-foreground ${INK[tone]}`}>
        {label}
        {status}
      </div>
      <p data-value className={`${BIG} ${typeof value === "number" ? "max-md:text-2xl" : "max-md:text-xl"}`}>
        {value}
      </p>
      {children}
    </div>
  );
}

/**
 * What is owed today. The one deep purple tile on a page, and never used for anything else (ADR-044): whoever has
 * learnt it on one screen finds the same figure, under the same name, on the next. On a phone it takes the row, and the
 * pairs under it stand side by side.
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
      className="grid min-w-0 content-start gap-1 rounded-lg bg-brand-deep px-5 py-4 max-md:order-first max-md:basis-full! max-md:p-5 text-sm text-white [--ring:var(--sidebar-ring)] [&_a]:text-white [&_dt]:text-sidebar-foreground max-md:[&>dl]:mt-3 max-md:[&>dl]:grid-flow-col max-md:[&>dl]:grid-cols-none max-md:[&>dl]:grid-rows-2 max-md:[&>dl]:border-t max-md:[&>dl]:border-sidebar-border max-md:[&>dl]:pt-3 max-md:[&_dd]:text-left"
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
