import type { ReactNode } from "react";
import type { Role } from "@/components/ui/status-roles";

const TONE: Record<Role, string> = {
  neutral: "bg-status-neutral-soft text-status-neutral-text",
  info: "bg-status-info-soft text-status-info-text",
  warning: "bg-status-warning-soft text-status-warning-text",
  success: "bg-status-success-soft text-status-success-text",
  danger: "bg-status-danger-soft text-status-danger-text",
};

/**
 * A note in a status tone. `refusal` makes it `role="alert"` and focusable, so a refused action is announced and can
 * take focus (`ref`); otherwise it is a plain note.
 */
export function Alert({
  tone,
  refusal = false,
  children,
  className = "",
  testId,
  ref,
}: {
  tone: Role;
  refusal?: boolean;
  children: ReactNode;
  className?: string;
  testId?: string;
  ref?: React.Ref<HTMLDivElement>;
}) {
  return (
    <div
      ref={ref}
      data-testid={testId}
      {...(refusal ? { role: "alert", tabIndex: -1 } : {})}
      className={`rounded-lg px-4 py-3 text-sm ${TONE[tone]} ${className}`.trim()}
    >
      {children}
    </div>
  );
}
