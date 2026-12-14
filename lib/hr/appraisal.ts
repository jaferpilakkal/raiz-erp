// A yearly appraisal (remaining-portals §3.11): who fills it in, its points and its average. Pure.
import type { AuthUser, Role } from "@/lib/authz";
import { formatMonth } from "@/lib/format";

export type Mark = { point: string; mark: number };
/** A person's roles, each where they hold it; somebody without a login has none. */
export type Held = readonly { role: Role; institutionId: string }[];
export type Filler = "academic_coordinator" | "hr" | "super_admin";

/** The super admin for HR and the coordinators, the coordinator for teachers, HR for everybody else. Never chosen. */
export const fillerOf = (held: Held): Filler =>
  held.some((h) => h.role === "hr" || h.role === "academic_coordinator")
    ? "super_admin"
    : held.some((h) => h.role === "teacher")
      ? "academic_coordinator"
      : "hr";

/** The list of points it uses (H13). */
export const pointsFor = (held: Held) =>
  held.some((h) => h.role === "teacher") ? ("appraisal_teacher" as const) : ("appraisal_other" as const);

/** Whether the user fills in this person's: a coordinator where the person teaches, HR where the person is employed. */
export function fills(user: AuthUser, of: { institutionId: string; held: Held }): boolean {
  if (!user.isActive) return false;
  if (user.superAdmin) return true;
  const filler = fillerOf(of.held);
  if (filler === "super_admin") return false;
  const at =
    filler === "hr" ? [of.institutionId] : of.held.filter((h) => h.role === "teacher").map((h) => h.institutionId);
  return user.grants.some((g) => g.role === filler && at.includes(g.institutionId));
}

/** Whether the bell asks this user to fill it in: HR starts them all, so it is not told about its own. */
export const asked = (user: AuthUser, of: { institutionId: string; held: Held }) =>
  user.superAdmin ? fillerOf(of.held) === "super_admin" : fillerOf(of.held) !== "hr" && fills(user, of);

/** The average to one decimal, halves up: 4, 5, 4, 4, 4 is "4.2". */
export const average = (marks: readonly Mark[]) =>
  (Math.round((marks.reduce((s, m) => s + m.mark, 0) * 10) / marks.length) / 10).toFixed(1);

export const periodText = (from: string, to: string) =>
  from === to
    ? formatMonth(from)
    : from.slice(0, 4) === to.slice(0, 4)
      ? `${formatMonth(from).slice(0, 3)} to ${formatMonth(to)}`
      : `${formatMonth(from)} to ${formatMonth(to)}`;

export const APPRAISAL_STATE = {
  to_fill: { label: "To fill in", role: "warning" },
  to_finish: { label: "To finish", role: "warning" },
  finished: { label: "Finished", role: "success" },
} as const;
export const fillerText = (f: Filler) =>
  ({ academic_coordinator: "coordinator", hr: "HR", super_admin: "super admin" })[f];
