// The portal's files (decision 11): the bucket `transport`, under the bus's or the crew member's id. Writes no table.
import type { AuthUser } from "@/lib/authz";
import type { Tx } from "@/lib/db/client";
import type { BooksResult, Refusal } from "@/lib/workflows/books/run";
import { saving, store, type RemarkFile, type Stored } from "@/lib/workflows/teachers/files";
import { removeDocuments } from "@/lib/workflows/uploads";

export { chosenFile, STALE, type RemarkFile as TransportFile } from "@/lib/workflows/teachers/files";

/** The chosen files by name, all stored or none; a name with nothing chosen is left out. */
export async function storeFiles<K extends string>(
  ownerId: string,
  files: Partial<Record<K, RemarkFile | null>>,
): Promise<{ ok: true; stored: Partial<Record<K, Stored>> } | Refusal> {
  const stored: Partial<Record<K, Stored>> = {};
  for (const [key, file] of Object.entries(files) as [K, RemarkFile | null][]) {
    if (!file) continue;
    const s = await store(ownerId, file, "transport");
    if (!s.ok) {
      await removeDocuments((Object.values(stored) as Stored[]).map((f) => f.path), "transport"); // prettier-ignore
      return s;
    }
    stored[key] = s;
  }
  return { ok: true, stored };
}

/** `run` for this portal; what was stored for a save that does not happen is removed again. */
export const savingFiles = (
  actor: Pick<AuthUser, "id">,
  stored: Partial<Record<string, Stored>>,
  fn: (tx: Tx) => Promise<BooksResult>,
  refusals: Record<string, string> = {},
) => saving(actor, Object.values(stored) as Stored[], fn, "transport", refusals);
