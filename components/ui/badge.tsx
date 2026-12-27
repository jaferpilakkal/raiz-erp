import type { ReactNode } from "react";
import type { Role } from "@/components/ui/status-roles";

const DOT: Record<Role, string> = {
  neutral: "bg-status-neutral-dot",
  info: "bg-status-info-dot",
  warning: "bg-status-warning-dot",
  success: "bg-status-success-dot",
  danger: "bg-status-danger-dot",
};

const PILL: Record<Role, string> = {
  neutral: "max-md:bg-status-neutral-soft max-md:text-status-neutral-text",
  info: "max-md:bg-status-info-soft max-md:text-status-info-text",
  warning: "max-md:bg-status-warning-soft max-md:text-status-warning-text",
  success: "max-md:bg-status-success-soft max-md:text-status-success-text",
  danger: "max-md:bg-status-danger-soft max-md:text-status-danger-text",
};

/**
 * The only way to draw a status (plan 4.5): a dot in the role's colour and the words in ink, so colour is never the
 * only signal. The words are the status itself; `role` only picks the colour. On a phone the words stand on that colour,
 * a pill that is found at a glance in a list (ADR-063).
 */
export function Badge({ role, children, testId }: { role: Role; children: ReactNode; testId?: string }) {
  return (
    <span
      data-badge=""
      data-testid={testId}
      className={`inline-flex items-center gap-2 text-xs whitespace-nowrap max-md:w-fit max-md:rounded-full max-md:px-2 max-md:py-0.5 ${PILL[role]}`}
    >
      <span aria-hidden="true" className={`size-2 shrink-0 rounded-full max-md:hidden ${DOT[role]}`} />
      {children}
    </span>
  );
}
