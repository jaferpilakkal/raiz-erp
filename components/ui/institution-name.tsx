import type { ReactNode } from "react";
import { institutionTone } from "@/lib/institutions";

const BAR = { green: "bg-brand-green", purple: "bg-brand-purple" } as const;

/**
 * An institution in a list or a header: an upright bar in its brand colour, always beside its name (ADR-044). A bar,
 * never a dot: a dot is a status. `children` is a shorter form of the name, for a narrow column.
 */
export function InstitutionName({ name, children }: { name: string; children?: ReactNode }) {
  return (
    <span className="whitespace-nowrap">
      {/* inline, not flex: the name then keeps the baseline of the words around it */}
      <span
        aria-hidden="true"
        className={`mr-2 inline-block h-3.5 w-1 rounded-sm align-[-0.125em] ${BAR[institutionTone(name)]}`}
      />
      {children ?? name}
    </span>
  );
}
