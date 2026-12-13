import { RIBBON } from "@/lib/ribbon";

/** The brand's yellow and green ribbon, as the letterhead page draws it at its foot. Decorative. */
export function Ribbon({ className = "", thin = false }: { className?: string; thin?: boolean }) {
  const line = thin
    ? { strokeWidth: 2.5, vectorEffect: "non-scaling-stroke" as const }
    : { strokeWidth: RIBBON.stroke };
  return (
    <svg viewBox={RIBBON.viewBox} preserveAspectRatio="none" aria-hidden="true" className={`block w-full ${className}`}>
      <path d={RIBBON.yellow} fill="none" className="stroke-brand-yellow" {...line} />
      <path d={RIBBON.green} fill="none" className="stroke-brand-green" {...line} />
    </svg>
  );
}
