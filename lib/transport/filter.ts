// Students' filters (R2): what the screen, its file and its print narrow by, so the three hold the same children.
import type { TransportStudent } from "@/lib/db/transport/students";

const OF = {
  gradeId: (s: TransportStudent) => s.gradeId,
  divisionId: (s: TransportStudent) => s.divisionId,
  areaId: (s: TransportStudent) => s.areaId,
  busId: (s: TransportStudent) => s.place?.busId,
  routeId: (s: TransportStudent) => s.place?.routeId,
};
const KEYS = Object.keys(OF) as (keyof typeof OF)[];

/** `unassigned`: the "Not assigned" tab. */
export type TransportFilter = { [K in keyof typeof OF]?: string } & { unassigned?: boolean };

export const filtered = <T extends TransportStudent>(rows: T[], f: TransportFilter): T[] =>
  rows.filter((r) => !(f.unassigned && r.place) && KEYS.every((k) => !f[k] || OF[k](r) === f[k]));

/** What of `f` narrows: a value no child has any more does not, nor a division of another grade than the chosen one. */
export function known(rows: TransportStudent[], f: TransportFilter): TransportFilter {
  const out: TransportFilter = f.unassigned ? { unassigned: true } : {};
  for (const k of KEYS) {
    const from = k === "divisionId" && out.gradeId ? rows.filter((r) => r.gradeId === out.gradeId) : rows;
    if (f[k] && from.some((r) => OF[k](r) === f[k])) out[k] = f[k];
  }
  return out;
}
