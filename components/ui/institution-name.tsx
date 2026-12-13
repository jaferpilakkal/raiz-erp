import type { ReactNode } from "react";
import { institutionTone } from "@/lib/institutions";

const BAR = { green: "bg-brand-green", purple: "bg-brand-purple" } as const;

/**
 * An institution in a list or a header: an upright bar in its brand colour, always beside its name (ADR-044). A bar,
 * never a dot: a dot is a status. `children` is a shorter form of the name, for a narrow column.
 */
export function InstitutionName({ name, children }: { name: string; children?: ReactNode }) {
  return (
    <span className="inline-flex items-center gap-2 whitespace-nowrap">
      <span aria-hidden="true" className={`h-3.5 w-1 shrink-0 rounded-sm ${BAR[institutionTone(name)]}`} />
      {children ?? name}
    </span>
  );
}
