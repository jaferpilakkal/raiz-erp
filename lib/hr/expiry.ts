// When a person's documents and contract run out (remaining-portals §3.7): 60 days before, 30 before, and once over.
import type { Role } from "@/components/ui/status-roles";
import { daysBetween } from "@/lib/books/dates";
import { FILE_KINDS, FILE_LABEL, type StaffFileKind } from "./labels";

export type ExpiryStep = "60" | "30" | "expired";

/** Days from today until it ends: 0 on its last day, below 0 once it is over. */
export const daysLeft = (today: string, expires: string) => daysBetween(today, expires) - 1;

/** The step a date has reached; null while it is more than 60 days away. */
export function expiryStep(today: string, expires: string): ExpiryStep | null {
  const left = daysLeft(today, expires);
  return left < 0 ? "expired" : left <= 30 ? "30" : left <= 60 ? "60" : null;
}

const STEP_ROLE: Record<ExpiryStep, Role> = { "60": "neutral", "30": "warning", expired: "danger" };
/** How soon a date comes, once it is within 60 days: "54 days", "last day today", "expired". */
export function leftText(today: string, expires: string): { text: string; role: Role } | null {
  const step = expiryStep(today, expires);
  const left = daysLeft(today, expires);
  const text = left < 0 ? "expired" : left === 0 ? "last day today" : `${left} day${left === 1 ? "" : "s"}`;
  return step && { text, role: STEP_ROLE[step] };
}

export type StaffPapers = {
  files: { kind: StaffFileKind; expiresOn: string | null }[];
  contractEnds: string | null;
  ministryNo: string | null;
};
/** What the staff list says of a person (H2): what runs out, the soonest first, then quietly what has not come yet. */
export function staffNotes(p: StaffPapers, today: string): { text: string; role: Role | null }[] {
  const dated = [
    ...FILE_KINDS.map((k) => ({ what: FILE_LABEL[k], on: p.files.find((f) => f.kind === k)?.expiresOn })),
    { what: "Contract", on: p.contractEnds },
  ].flatMap(({ what, on }) => (on ? [{ what, on, left: leftText(today, on) }] : []));
  return [
    ...dated
      .sort((a, b) => a.on.localeCompare(b.on))
      .flatMap(({ what, left }) =>
        left ? [{ text: left.text === "expired" ? `${what} expired` : `${what}, ${left.text}`, role: left.role }] : [],
      ),
    ...(p.files.some((f) => f.kind === "emirates_id") ? [] : [{ text: "no Emirates ID yet", role: null }]),
    ...(p.ministryNo ? [] : [{ text: "no ministry number yet", role: null }]),
  ];
}
