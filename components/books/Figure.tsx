import type { ReactNode } from "react";
import { Money } from "@/components/ui/money";

/** One figure of the books: what it is, its amount, and a line under it. */
export const Figure = ({
  label,
  fils,
  note,
  testId,
}: {
  label: string;
  fils: number;
  note?: ReactNode;
  testId?: string;
}) => (
  <div className="flex flex-col rounded-lg border bg-card px-4 py-4" data-testid={testId}>
    <div className="text-sm text-muted-foreground">{label}</div>
    <div data-value className="mt-1 text-2xl font-semibold">
      <Money value={fils} fils />
    </div>
    <div className="min-h-4 text-xs text-muted-foreground">{note}</div>
  </div>
);
