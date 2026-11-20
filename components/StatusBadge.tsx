import { STATUS_LABEL, STUDENT_STATUS_LABEL } from "@/lib/applications/labels";

/** One meaning per colour on every screen (docs/design-system.md → Status). */
export const STATUS_TONE = {
  submitted: "office", // waiting on the office
  needs_info: "parent", // waiting on the parent
  approved: "ok",
  enrolled: "enrolled",
  completed: "done",
  rejected: "closed",
  withdrawn: "closed",
  active: "ok",
  alumni: "done",
} as const;

export type Tone = (typeof STATUS_TONE)[keyof typeof STATUS_TONE];

const TONE_CLASS: Record<Tone, string> = {
  office: "bg-status-office-soft text-status-office",
  parent: "bg-status-parent-soft text-status-parent",
  ok: "bg-status-ok-soft text-status-ok",
  enrolled: "bg-status-enrolled-soft text-status-enrolled",
  closed: "bg-status-closed-soft text-status-closed",
  done: "bg-status-done-soft text-status-done",
};

/** A small chip in a status colour, for a fact that is not a status (a check, a count, "Not assigned"). */
export const chip = (tone: Tone) => `rounded-md px-2 py-0.5 text-xs font-medium whitespace-nowrap ${TONE_CLASS[tone]}`;

const LABEL: Record<keyof typeof STATUS_TONE, string> = { ...STATUS_LABEL, ...STUDENT_STATUS_LABEL };

export function StatusBadge({ status, testId }: { status: keyof typeof STATUS_TONE; testId?: string }) {
  return (
    <span
      data-testid={testId}
      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium whitespace-nowrap ${TONE_CLASS[STATUS_TONE[status]]}`}
    >
      <span aria-hidden="true" className="size-1.5 rounded-full bg-current" />
      {LABEL[status]}
    </span>
  );
}
