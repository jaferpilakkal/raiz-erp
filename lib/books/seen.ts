import { createHash } from "node:crypto";

type Row = { id: string; name: string | null; isActive: boolean; holder?: string | null };

/** A list behind the switch as its form shows it: a save is refused once somebody else has changed one of its rows. */
export const seenOf = (rows: Row[]) =>
  createHash("sha256")
    .update(JSON.stringify(rows.map((r) => [r.id, r.name ?? "", r.isActive, r.holder ?? ""]).sort()))
    .digest("hex");
