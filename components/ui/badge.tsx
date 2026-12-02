import type { ReactNode } from "react";
import type { Role } from "@/components/ui/status-roles";

const DOT: Record<Role, string> = {
  neutral: "bg-status-neutral-dot",
  info: "bg-status-info-dot",
  warning: "bg-status-warning-dot",
  success: "bg-status-success-dot",
  danger: "bg-status-danger-dot",
};

/**
 * The only way to draw a status (plan 4.5): a dot in the role's colour and the words in ink, so colour is never the
 * only signal. The words are the status itself; `role` only picks the dot.
 */
export function Badge({ role, children, testId }: { role: Role; children: ReactNode; testId?: string }) {
  return (
    <span data-testid={testId} className="inline-flex items-center gap-2 text-xs font-medium whitespace-nowrap">
      <span aria-hidden="true" className={`size-2 shrink-0 rounded-full ${DOT[role]}`} />
      {children}
    </span>
  );
}
