// HR's short lists (H13): job titles, departments, allowances and the points of an appraisal. Renamed, switched off, added.
import { eq } from "drizzle-orm";
import type { Tx } from "@/lib/db/client";
import { hrListItem } from "@/lib/db/schema";
import type { HrListsInput } from "@/lib/validators/hr";
import { changedSince, done, run, type BooksResult } from "@/lib/workflows/books/run";

type Kind = typeof hrListItem.$inferSelect.kind;

export function saveHrLists(actorId: string, input: HrListsInput): Promise<BooksResult> {
  const { institutionId, name, active, newName } = input;
  return run(
    actorId,
    "unlock",
    async (tx) => {
      const own = await tx.select().from(hrListItem).where(eq(hrListItem.institutionId, institutionId)).for("update");
      const stale = changedSince(own, input);
      if (stale) return stale;
      for (const i of own) {
        const set = { name: name[i.id], isActive: i.id in active };
        if (set.name && (set.name !== i.name || set.isActive !== i.isActive))
          await tx.update(hrListItem).set(set).where(eq(hrListItem.id, i.id));
      }
      for (const [kind, added] of Object.entries(newName))
        if (added) await tx.insert(hrListItem).values({ institutionId, kind: kind as Kind, name: added });
      return done;
    },
    { hr_list_item_name: "That name is already on the list." },
  );
}

/** The allowance of that name, added to the list when it is new and put back in use when it was switched off. */
export async function allowanceNamed(tx: Tx, institutionId: string, name: string): Promise<string> {
  const own = await tx.select().from(hrListItem).where(eq(hrListItem.institutionId, institutionId));
  const known = own.find((i) => i.kind === "allowance" && i.name.toLowerCase() === name.toLowerCase());
  if (known?.isActive) return known.id;
  if (known) {
    await tx.update(hrListItem).set({ isActive: true }).where(eq(hrListItem.id, known.id));
    return known.id;
  }
  const [added] = await tx
    .insert(hrListItem)
    .values({ institutionId, kind: "allowance", name })
    .returning({ id: hrListItem.id });
  return added.id;
}
