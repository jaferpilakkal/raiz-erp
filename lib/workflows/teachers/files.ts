// What the class's and the teachers' files share, and both kinds of remark behind the switch. Writes no table.
import { randomUUID } from "node:crypto";
import { supabaseAdmin } from "@/lib/auth/supabase";
import type { AuthUser } from "@/lib/authz";
import { stamp } from "@/lib/books/seen";
import { today } from "@/lib/db/applications";
import { db, type Db, type Tx } from "@/lib/db/client";
import { classAccess } from "@/lib/db/teachers/classes";
import type { RemarkRow } from "@/lib/db/teachers/remarks";
import { PART_ERROR, processNamed } from "@/lib/uploads/document";
import { fail, run, type BooksResult, type Refusal } from "@/lib/workflows/books/run";
import { removeDocuments } from "@/lib/workflows/uploads";

// the Transportation portal keeps its files the same way, in a bucket of its own
type Bucket = "teachers" | "transport";
/** A file as chosen: its name on the person's device and its bytes. */
export type RemarkFile = { name: string; bytes: Buffer };
export type Stored = { path: string; fileName: string };

export const STALE = fail(
  "stale",
  "Someone else saved this since you opened it. Reload the page to see their changes.",
);

/** A chosen file as a workflow takes it; nothing chosen (or an empty file) is no file. */
export async function chosenFile(value: FormDataEntryValue | null): Promise<RemarkFile | null> {
  return value instanceof File && value.size
    ? { name: value.name, bytes: Buffer.from(await value.arrayBuffer()) }
    : null;
}

/** The institution of the class, when the actor has it today as its teacher. */
export async function taught(actor: AuthUser, divisionId: string, q: Db | Tx = db()) {
  const access = await classAccess(actor, divisionId, today(), q);
  return access?.as === "teacher" ? access.institutionId : null;
}

export const remarksStamp = (rows: RemarkRow[]) => stamp(rows.map((r) => [r.id, r.kind, r.text, r.path]));

/** Checked and hardened, then kept under its owner's id by a name of its own: nothing is ever written over. */
export async function store(
  folder: string,
  file: RemarkFile,
  bucket: Bucket = "teachers",
): Promise<({ ok: true } & Stored) | Refusal> {
  const r = await processNamed(file.name, file.bytes);
  if (!r.ok)
    return fail(r.reason, r.reason === "not_a_document" ? "The file must be a PDF, JPG or PNG." : PART_ERROR[r.reason]);
  const path = `${folder}/${randomUUID()}.${r.part.kind}`;
  const { error } = await supabaseAdmin()
    .storage.from(bucket)
    .upload(path, r.part.bytes, { contentType: r.part.kind === "pdf" ? "application/pdf" : "image/jpeg" });
  if (error) return fail("document_not_stored", PART_ERROR.not_stored);
  return { ok: true, path, fileName: file.name.slice(-120) };
}

const drop = (stored: Iterable<Stored>, bucket: Bucket = "teachers") => removeDocuments([...stored].map((s) => s.path), bucket); // prettier-ignore

/** The replacements by remark id, all stored or none. A remark removed keeps the file it had. */
export async function storeAll(
  institutionId: string,
  files: Record<string, RemarkFile>,
  gone: Record<string, unknown>,
): Promise<{ ok: true; stored: Map<string, Stored> } | Refusal> {
  const stored = new Map<string, Stored>();
  for (const [id, file] of Object.entries(files)) {
    if (id in gone) continue; // a new file would be named by no row
    const s = await store(institutionId, file);
    if (!s.ok) {
      await drop(stored.values());
      return s;
    }
    stored.set(id, s);
  }
  return { ok: true, stored };
}

/** Runs the save; what was stored for it is removed again when the save does not happen. */
export async function saving(
  actor: Pick<AuthUser, "id">,
  stored: Stored[],
  fn: (tx: Tx) => Promise<BooksResult>,
  bucket: Bucket = "teachers",
  refusals: Record<string, string> = {},
): Promise<BooksResult> {
  const saved = await run(actor.id, bucket, fn, refusals).catch(async (e) => {
    await drop(stored, bucket);
    throw e;
  });
  if (!saved.ok) await drop(stored, bucket);
  return saved;
}

type Fields = {
  seen: string;
  kind: Record<string, RemarkRow["kind"]>;
  text: Record<string, string>;
  gone: Record<string, unknown>;
};

/** What the save behind the switch changes, by row; null when the list is no longer what the form showed. */
export function changes(actor: AuthUser, own: RemarkRow[], input: Fields, stored: Map<string, Stored>) {
  // a file for a remark that is not on this list would be kept with no row to name it
  if (input.seen !== remarksStamp(own) || [...stored.keys()].some((id) => !own.some((r) => r.id === id))) return null;
  return own.flatMap((r) => {
    const file = stored.get(r.id);
    const [kind, text, gone] = [input.kind[r.id] ?? r.kind, input.text[r.id] ?? r.text, r.id in input.gone];
    if (!gone && !file && kind === r.kind && text === r.text) return [];
    const set = gone
      ? { removedAt: new Date(), removedBy: actor.id }
      : { kind, text, path: file?.path, fileName: file?.fileName };
    return [{ id: r.id, set }];
  });
}
