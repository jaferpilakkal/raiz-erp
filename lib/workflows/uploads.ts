import { createHash, randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import { supabaseAdmin } from "@/lib/auth/supabase";
import { db, type Db, type Tx } from "@/lib/db/client";
import { joinParts, PART_ERROR, processPart, type Part, type PartRefusal } from "@/lib/uploads/document";
import { DOCUMENTS, docColumn, type DocumentKey, type DocumentParts } from "@/lib/validators/documents";

// The form's documents (owner, 7 Dec 2026, ADR-038 §5): each file goes up as it is chosen (`stagePart`, into the private
// `uploads` bucket under a random token); a save sends the tokens, and the workflow joins each document's parts into
// one PDF (`joinDocuments`), stores it in the private `documents` bucket and, after its commit, drops the parts.

const UPLOADS = "uploads";
const DOCUMENTS_BUCKET = "documents";
const partPath = (token: string) => `parts/${token}`;

export type StageResult = { ok: true; token: string } | { ok: false; reason: PartRefusal; message: string };

/** One chosen file: checked by its bytes (a photo re-encoded, a PDF kept), then kept under a random token. */
export async function stagePart(bytes: Buffer): Promise<StageResult> {
  const r = await processPart(bytes);
  if (!r.ok) return { ...r, message: PART_ERROR[r.reason] };
  const token = `${randomUUID()}.${r.part.kind}`;
  const { error } = await supabaseAdmin()
    .storage.from(UPLOADS)
    .upload(partPath(token), r.part.bytes, { contentType: r.part.kind === "pdf" ? "application/pdf" : "image/jpeg" });
  return error ? { ok: false, reason: "not_stored", message: PART_ERROR.not_stored } : { ok: true, token };
}

/** Staged files joined into one PDF, and where it goes. */
export type Stored = { path: string; pdf: Buffer; tokens: string[] };
/** A document joined from its parts, named from its content under the record's folder. */
export type Joined = Stored & { key: DocumentKey };
export type JoinResult = { ok: true; docs: Joined[] } | { ok: false; field: `doc.${DocumentKey}`; message: string };

/** The staged files as one PDF; null when one is no longer in `uploads` (swept after a day) or cannot be read. */
export async function joinStaged(tokens: string[]): Promise<Buffer | null> {
  const read: Part[] = [];
  for (const t of tokens) {
    const { data, error } = await supabaseAdmin().storage.from(UPLOADS).download(partPath(t));
    if (error || !data) return null;
    read.push({ kind: t.endsWith(".pdf") ? "pdf" : "jpg", bytes: Buffer.from(await data.arrayBuffer()) });
  }
  return joinParts(read).catch(() => null);
}

/**
 * Each document that has parts, joined into one PDF at `<folder>/<key>-<hash>.pdf` (folder `applications/<id>` or
 * `students/<id>`). Read before any transaction opens. A part no longer in `uploads` (swept after a day) asks again.
 */
export async function joinDocuments(folder: string, parts: DocumentParts): Promise<JoinResult> {
  const docs: Joined[] = [];
  for (const { key, label } of DOCUMENTS) {
    const tokens = parts[key];
    if (!tokens.length) continue;
    const pdf = await joinStaged(tokens);
    if (!pdf) return { ok: false, field: `doc.${key}`, message: `${label}: choose the file again.` };
    const hash = createHash("sha256").update(pdf).digest("hex").slice(0, 12);
    docs.push({ key, path: `${folder}/${key}-${hash}.pdf`, pdf, tokens });
  }
  return { ok: true, docs };
}

/** The columns a save writes: `<key>DocPath` of each joined document. */
export const docColumns = (docs: Joined[]) =>
  Object.fromEntries(docs.map((d) => [docColumn(d.key), d.path])) as Partial<
    Record<ReturnType<typeof docColumn>, string>
  >;

/**
 * Stores the joined documents; on a refusal removes what this call stored and returns false, except `keep`: the
 * record's own files, which a re-sent file of the same content overwrote in place (same content, same name).
 */
export async function storeDocuments(docs: Stored[], keep: string[] = [], bucket = DOCUMENTS_BUCKET): Promise<boolean> {
  const stored: string[] = [];
  for (const d of docs) {
    const { error } = await supabaseAdmin()
      .storage.from(bucket)
      .upload(d.path, d.pdf, { contentType: "application/pdf", upsert: true });
    if (error) {
      await removeDocuments(
        stored.filter((p) => !keep.includes(p)),
        bucket,
      );
      return false;
    }
    stored.push(d.path);
  }
  return true;
}

export async function removeDocuments(paths: string[], bucket = DOCUMENTS_BUCKET) {
  if (paths.length) await supabaseAdmin().storage.from(bucket).remove(paths);
}

/** After the commit: the parts are not needed any more. A failure here is left to the daily sweep, never to the save. */
export async function dropParts(docs: Stored[]) {
  const paths = docs.flatMap((d) => d.tokens.map(partPath));
  try {
    if (paths.length) await supabaseAdmin().storage.from(UPLOADS).remove(paths);
  } catch {
    // swept within a day
  }
}

/**
 * The retention job's sweep: every part staged more than 24 hours before `now` (a form never sent, a file chosen and
 * then removed), 1,000 per call as Storage allows.
 */
export async function sweepParts(now: Date, exec: Db | Tx = db()): Promise<number> {
  const cutoff = new Date(now.getTime() - 24 * 60 * 60 * 1000).toISOString();
  let removed = 0;
  for (;;) {
    const names = (
      await exec.execute<{ name: string }>(
        sql`select name from storage.objects where bucket_id = ${UPLOADS} and created_at < ${cutoff} limit 1000`,
      )
    ).map((r) => r.name);
    if (!names.length) return removed;
    const { error } = await supabaseAdmin().storage.from(UPLOADS).remove(names);
    if (error) throw new Error(`retention: parts not removed (${error.message})`);
    removed += names.length;
    if (names.length < 1000) return removed;
  }
}
