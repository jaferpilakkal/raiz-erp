"use client";

import { createContext, useContext, type ReactNode } from "react";
import { institutionTone, type ToneOf } from "@/lib/institutions";

const BAR = { green: "bg-brand-green", purple: "bg-brand-purple" } as const;
const Tones = createContext<ToneOf>({});

/** The colours Masters keeps, for every `InstitutionName` inside; the staff layout gives them once. */
export function InstitutionTones({ tones, children }: { tones: ToneOf; children: ReactNode }) {
  return <Tones.Provider value={tones}>{children}</Tones.Provider>;
}

/**
 * An institution in a list or a header: an upright bar in its brand colour, always beside its name (ADR-044). A bar,
 * never a dot: a dot is a status.
 */
export function InstitutionName({ name }: { name: string }) {
  const tone = institutionTone(useContext(Tones), name);
  return (
    <span className="whitespace-nowrap">
      {/* inline, not flex: the name then keeps the baseline of the words around it */}
      <span aria-hidden="true" className={`mr-2 inline-block h-3.5 w-1 rounded-sm align-[-0.125em] ${BAR[tone]}`} />
      {name}
    </span>
  );
}
