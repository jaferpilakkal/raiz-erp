import type { Role } from "@/components/ui/status-roles";
import { Tabs } from "@/components/ui/tabs";
import type { ChildTab } from "@/lib/db/family/children";

/** A child's photo, or their initials (P2, P3). The address is checked against the family's scope. */
export function ChildPhoto({ enrolmentId, name, hasPhoto }: { enrolmentId: string; name: string; hasPhoto: boolean }) {
  const box = "size-16 shrink-0 rounded-full";
  if (hasPhoto)
    return (
      // eslint-disable-next-line @next/next/no-img-element -- a private image through a short signed URL
      <img src={`/api/family/files/photo/${enrolmentId}`} alt="" className={`${box} object-cover`} />
    );
  const initials = name
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w.charAt(0).toUpperCase())
    .join("");
  return (
    <span aria-hidden="true" className={`${box} grid place-items-center bg-accent font-semibold text-brand-deep`}>
      {initials}
    </span>
  );
}

/** A link on a parent's page: 44 px to press. */
export const PARENT_LINK =
  "inline-flex min-h-11 items-center font-semibold text-primary underline underline-offset-4 hover:no-underline";

/** "A tab for each child" (P6, P7). */
export function ChildTabs({ page, tabs, current }: { page: string; tabs: ChildTab[]; current: string }) {
  return (
    <Tabs
      label="Child"
      className="[&_a]:h-11"
      items={tabs.map((t) => ({
        href: `${page}?child=${t.enrolmentId}`,
        label: t.label,
        current: t.enrolmentId === current,
      }))}
    />
  );
}

/** What became of a request for leave or transport, as a parent reads it. */
export const REQUEST_OUTCOME: Record<
  "waiting" | "approved" | "accepted" | "rejected" | "declined" | "taken_back" | "closed",
  { role: Role; word: string }
> = {
  waiting: { role: "warning", word: "Waiting" },
  approved: { role: "success", word: "Approved" },
  accepted: { role: "success", word: "Accepted" },
  rejected: { role: "danger", word: "Rejected" },
  declined: { role: "danger", word: "Declined" },
  taken_back: { role: "neutral", word: "Taken back" },
  closed: { role: "neutral", word: "Closed" },
};
