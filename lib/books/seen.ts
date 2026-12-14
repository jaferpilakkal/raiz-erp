import { createHash } from "node:crypto";

type Row = { id: string; name: string | null; isActive: boolean; holder?: string | null };

/** What a section behind the switch showed when its form was opened, in one short word. */
export const stamp = (shown: unknown) => createHash("sha256").update(JSON.stringify(shown)).digest("hex");

/** A list behind the switch as its form shows it: a save is refused once somebody else has changed one of its rows. */
export const seenOf = (rows: Row[]) => stamp(rows.map((r) => [r.id, r.name ?? "", r.isActive, r.holder ?? ""]).sort());
