import type { Role } from "@/components/ui/status-roles";
import { Tabs } from "@/components/ui/tabs";
import type { ChildTab } from "@/lib/db/family/children";
import { initials } from "@/lib/format";

/**
 * A child's photo over their initials (P2, P3), which stay when there is none or it cannot load. The address is checked
 * against the family's scope.
 */
export function ChildPhoto({ enrolmentId, name, hasPhoto }: { enrolmentId: string; name: string; hasPhoto: boolean }) {
  return (
    <span
      aria-hidden="true"
      className="relative grid size-16 shrink-0 place-items-center overflow-hidden rounded-full bg-accent font-semibold text-brand-deep max-md:in-[header]:bg-tray"
    >
      {initials(name)}
      {hasPhoto && (
        <span
          className="absolute inset-0 bg-cover bg-center"
          style={{ backgroundImage: `url(/api/family/files/photo/${enrolmentId})` }}
        />
      )}
    </span>
  );
}

/** A link on a parent's page: 44 px to press. */
export const PARENT_LINK =
  "inline-flex min-h-11 items-center font-semibold text-primary underline underline-offset-4 hover:no-underline";

/** The link of an entry (its `relative` box): a phone draws it as a small shape and opens it wherever the entry is pressed. */
export const ENTRY_LINK = `${PARENT_LINK} shrink-0 max-md:min-h-8 max-md:py-1 max-md:rounded-full max-md:bg-secondary max-md:px-4 max-md:text-sm max-md:no-underline max-md:after:absolute max-md:after:inset-0`;

/** A request or a remark in a list: on a phone what became of it stands at the end of its first line. */
export const OUTCOME_ENTRY =
  "grid justify-items-start gap-1 py-3 max-md:grid-cols-[minmax(0,1fr)_auto] max-md:gap-x-3 max-md:[&>*]:col-span-full max-md:[&>[data-badge]]:col-start-2 max-md:[&>[data-badge]]:row-start-1 max-md:[&>strong]:col-span-1";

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
