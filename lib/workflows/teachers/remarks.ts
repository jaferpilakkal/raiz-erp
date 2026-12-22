// Remarks about a teacher (T3): the only writer of `teacher_remark`.
import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { supabaseAdmin } from "@/lib/auth/supabase";
import { authorize, type AuthUser } from "@/lib/authz";
import { stamp } from "@/lib/books/seen";
import type { Tx } from "@/lib/db/client";
import { teacherOfCentre } from "@/lib/db/hr/staff";
import { staffMember, teacherRemark } from "@/lib/db/schema";
import { remarksOf, type RemarkRow } from "@/lib/db/teachers/remarks";
import { PART_ERROR, processNamed } from "@/lib/uploads/document";
import type { AddRemarkInput, RemarksInput } from "@/lib/validators/teachers";
import { done, fail, run, type BooksResult, type Refusal } from "@/lib/workflows/books/run";
import { removeDocuments } from "@/lib/workflows/uploads";

const BUCKET = "teachers";
/** A file as chosen: its name on the person's device and its bytes. */
export type RemarkFile = { name: string; bytes: Buffer };
type Stored = { path: string; fileName: string };

const NOT_THERE = fail("not_found", "This person is not available to you.");
const STALE = fail("stale", "Someone else saved this since you opened it. Reload the page to see their changes.");
const may = (actor: AuthUser, institutionId: string) => authorize(actor, "teachers.manage", { institutionId }).ok;

export const remarksStamp = (rows: RemarkRow[]) => stamp(rows.map((r) => [r.id, r.kind, r.text, r.path]));

/** Checked and hardened, then kept under the institution's id by a name of its own: nothing is ever written over. */
async function store(institutionId: string, file: RemarkFile): Promise<({ ok: true } & Stored) | Refusal> {
  const r = await processNamed(file.name, file.bytes);
  if (!r.ok)
    return fail(r.reason, r.reason === "not_a_document" ? "The file must be a PDF, JPG or PNG." : PART_ERROR[r.reason]);
  const path = `${institutionId}/${randomUUID()}.${r.part.kind}`;
  const { error } = await supabaseAdmin()
    .storage.from(BUCKET)
    .upload(path, r.part.bytes, { contentType: r.part.kind === "pdf" ? "application/pdf" : "image/jpeg" });
  if (error) return fail("document_not_stored", PART_ERROR.not_stored);
  return { ok: true, path, fileName: file.name.slice(-120) };
}

/** Runs the save; what was stored for it is removed again when the save does not happen. */
async function saving(actor: AuthUser, stored: Stored[], fn: (tx: Tx) => Promise<BooksResult>): Promise<BooksResult> {
  const drop = () => removeDocuments(stored.map((s) => s.path), BUCKET); // prettier-ignore
  const saved = await run(actor.id, "teachers", fn).catch(async (e) => {
    await drop();
    throw e;
  });
  if (!saved.ok) await drop();
  return saved;
}

export async function addRemark(actor: AuthUser, input: AddRemarkInput, file: RemarkFile | null): Promise<BooksResult> {
  const { institutionId, staffId, kind, text } = input;
  if (!may(actor, institutionId)) return NOT_THERE;
  const stored = file && (await store(institutionId, file));
  if (stored && !stored.ok) return stored;
  return saving(actor, stored ? [stored] : [], async (tx) => {
    if (!(await teacherOfCentre(tx, institutionId, staffId))) return NOT_THERE;
    await tx.insert(teacherRemark).values({
      institutionId,
      staffId,
      kind,
      text,
      path: stored?.path,
      fileName: stored?.fileName,
      addedBy: actor.id,
    });
    return done;
  });
}

/**
 * A teacher's remarks behind the switch (gap 10): kind, text or file put right, or one removed. `files` holds the
 * replacements by remark id. The row stays, and so does the old file in storage; the change log says who.
 */
export async function saveRemarks(
  actor: AuthUser,
  input: RemarksInput,
  files: Record<string, RemarkFile> = {},
): Promise<BooksResult> {
  const { institutionId, staffId } = input;
  if (!may(actor, institutionId)) return NOT_THERE;
  const stored = new Map<string, Stored>();
  for (const [id, file] of Object.entries(files)) {
    if (id in input.gone) continue; // a remark removed keeps the file it had; a new one would be named by no row
    const s = await store(institutionId, file);
    if (!s.ok) {
      await removeDocuments([...stored.values()].map((x) => x.path), BUCKET); // prettier-ignore
      return s;
    }
    stored.set(id, s);
  }
  return saving(actor, [...stored.values()], async (tx) => {
    // two saves of one teacher's remarks queue on the person's row
    await tx.select({ id: staffMember.id }).from(staffMember).where(eq(staffMember.id, staffId)).for("no key update");
    if (!(await teacherOfCentre(tx, institutionId, staffId))) return NOT_THERE;
    const own = await remarksOf(staffId, institutionId, tx);
    // a file for a remark that is not on this list would be kept with no row to name it
    if (input.seen !== remarksStamp(own) || [...stored.keys()].some((id) => !own.some((r) => r.id === id)))
      return STALE;
    for (const r of own) {
      const file = stored.get(r.id);
      const [kind, text, gone] = [input.kind[r.id] ?? r.kind, input.text[r.id] ?? r.text, r.id in input.gone];
      if (!gone && !file && kind === r.kind && text === r.text) continue;
      await tx
        .update(teacherRemark)
        .set(
          gone
            ? { removedAt: new Date(), removedBy: actor.id }
            : { kind, text, path: file?.path, fileName: file?.fileName },
        )
        .where(eq(teacherRemark.id, r.id));
    }
    return done;
  });
}

/** A teacher's name in Masters turned out to be a staff record (HR's start, DR-76): its remarks go with it. */
export async function moveRemarks(tx: Tx, from: string, to: string) {
  await tx.update(teacherRemark).set({ staffId: to }).where(eq(teacherRemark.staffId, from));
}
