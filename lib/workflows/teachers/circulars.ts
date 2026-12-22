// Circulars (T5, T11): the only writer of `circular`, `circular_audience` and `circular_read`. No email goes out.
import { eq, inArray } from "drizzle-orm";
import { authorize, type AuthUser } from "@/lib/authz";
import { stamp } from "@/lib/books/seen";
import { today } from "@/lib/db/applications";
import type { Tx } from "@/lib/db/client";
import { circular, circularAudience, circularRead } from "@/lib/db/schema";
import { audienceOf, circularChoices, circularFile, circularInstitution } from "@/lib/db/teachers/circulars";
import { withActor } from "@/lib/db/with-actor";
import { yearsOf } from "@/lib/db/years";
import type { PostCircularInput, SaveCircularInput, WithdrawCircularInput } from "@/lib/validators/teachers";
import { done, fail, run, type BooksResult, type Refusal } from "@/lib/workflows/books/run";
import { openingYear } from "@/lib/years";
import { saving, STALE, store, type RemarkFile } from "./files";

const NOT_THERE = fail("not_found", "This circular is not available to you.");
const BOTH = fail("file_and_link", "Add a file or a link, not both.");
const NO_YEAR = fail("no_year", "This institution has no academic year yet. Add one in Masters first.");
const may = (actor: AuthUser, institutionId: string) => authorize(actor, "circular.post", { institutionId }).ok;

type Row = { gradeId: string; divisionId: string | null };
type Shown = { title: string; text: string; path: string | null; link: string | null };
const key = (r: Row) => `${r.gradeId}:${r.divisionId ?? ""}`;

/** What the record showed behind the switch, as `remarksStamp`. */
export const circularStamp = (c: Shown, audience: Row[]) =>
  stamp([c.title, c.text, c.path, c.link, audience.map(key).sort()]);

/**
 * The audience rows of what was chosen. No row means the whole institution, so an empty or unknown choice is refused
 * and never stored by accident.
 */
async function audience(
  tx: Tx,
  institutionId: string,
  yearId: string,
  input: Pick<SaveCircularInput, "scope" | "gradeIds" | "divisionIds">,
  keep: Row[] = [],
): Promise<Row[] | Refusal> {
  if (!input.scope) return fail("invalid", "Choose who it is for");
  if (input.scope === "all") return [];
  const ids = new Set(input.scope === "grades" ? input.gradeIds : input.divisionIds);
  const choices = await circularChoices(institutionId, yearId, keep, tx);
  const rows =
    input.scope === "grades"
      ? choices.grades.filter((g) => ids.has(g.id)).map((g) => ({ gradeId: g.id, divisionId: null }))
      : choices.divisions.filter((d) => ids.has(d.id)).map((d) => ({ gradeId: d.gradeId, divisionId: d.id }));
  if (ids.size && rows.length === ids.size) return rows;
  return input.scope === "grades"
    ? fail("no_grade", "Choose at least one grade")
    : fail("no_class", "Choose at least one class");
}

export async function postCircular(
  actor: AuthUser,
  input: PostCircularInput,
  file: RemarkFile | null,
): Promise<BooksResult> {
  const { institutionId, readers, title, text, link } = input;
  if (!may(actor, institutionId)) return NOT_THERE;
  if (file && link) return BOTH;
  // the year of the day it is posted (DR-17); the next one while that has no children in Raiz: nobody would get it (gap 21)
  const year = openingYear(await yearsOf([institutionId]), today());
  if (!year) return NO_YEAR;
  const stored = file && (await store(institutionId, file));
  if (stored && !stored.ok) return stored;
  const sender =
    actor.superAdmin || actor.grants.some((g) => g.role === "institution_admin" && g.institutionId === institutionId)
      ? "management"
      : "academic";
  return saving(actor, stored ? [stored] : [], async (tx) => {
    const rows = readers === "parents" ? await audience(tx, institutionId, year.id, input) : [];
    if (!Array.isArray(rows)) return rows;
    const own = { institutionId, academicYearId: year.id, readers };
    const [{ id }] = await tx
      .insert(circular)
      .values({
        ...own,
        sender,
        title,
        text,
        link,
        path: stored?.path,
        fileName: stored?.fileName,
        postedBy: actor.id,
      })
      .returning({ id: circular.id });
    if (rows.length) await tx.insert(circularAudience).values(rows.map((r) => ({ ...own, ...r, circularId: id })));
    return done;
  });
}

const locked = async (tx: Tx, id: string) =>
  (await tx.select().from(circular).where(eq(circular.id, id)).for("no key update"))[0]!; // never deleted

/** The record behind the switch (gap 9). Who it is from, its readers and its year stay as posted. */
export async function saveCircular(
  actor: AuthUser,
  input: SaveCircularInput,
  file: RemarkFile | null,
): Promise<BooksResult> {
  const { circularId, title, text, link } = input;
  const institutionId = await circularInstitution(circularId);
  if (!institutionId || !may(actor, institutionId)) return NOT_THERE;
  const stored = file && (await store(institutionId, file));
  if (stored && !stored.ok) return stored;
  return saving(actor, stored ? [stored] : [], async (tx) => {
    const now = await locked(tx, circularId);
    const before = await audienceOf([circularId], tx);
    if (now.withdrawnAt || input.seen !== circularStamp(now, before)) return STALE;
    const kept = input.removeFile ? { path: null, fileName: null } : { path: now.path, fileName: now.fileName };
    const next = stored ? { path: stored.path, fileName: stored.fileName } : kept;
    if (next.path && link) return BOTH;
    const own = { institutionId, academicYearId: now.academicYearId, readers: now.readers };
    const rows = now.readers === "parents" ? await audience(tx, institutionId, now.academicYearId, input, before) : [];
    if (!Array.isArray(rows)) return rows;
    await tx
      .update(circular)
      .set({ title, text, link, ...next })
      .where(eq(circular.id, circularId));
    const had = new Set(before.map(key));
    const wanted = new Set(rows.map(key));
    const gone = await tx
      .select({ id: circularAudience.id, gradeId: circularAudience.gradeId, divisionId: circularAudience.divisionId })
      .from(circularAudience)
      .where(eq(circularAudience.circularId, circularId));
    const remove = gone.filter((r) => !wanted.has(key(r))).map((r) => r.id);
    if (remove.length) await tx.delete(circularAudience).where(inArray(circularAudience.id, remove));
    const add = rows.filter((r) => !had.has(key(r)));
    if (add.length) await tx.insert(circularAudience).values(add.map((r) => ({ ...own, ...r, circularId })));
    return done;
  });
}

export async function withdrawCircular(actor: AuthUser, { circularId }: WithdrawCircularInput): Promise<BooksResult> {
  const institutionId = await circularInstitution(circularId);
  if (!institutionId || !may(actor, institutionId)) return NOT_THERE;
  return run(actor.id, "teachers", async (tx) => {
    if ((await locked(tx, circularId)).withdrawnAt) return STALE;
    await tx
      .update(circular)
      .set({ withdrawnAt: new Date(), withdrawnBy: actor.id })
      .where(eq(circular.id, circularId));
    return done;
  });
}

/** A teacher opened a live circular for teachers where they teach: "New" goes for them. */
export async function readCircular(actor: AuthUser, circularId: string): Promise<BooksResult> {
  const c = await circularFile(circularId);
  const theirs =
    c &&
    c.readers === "teachers" &&
    !c.withdrawnAt &&
    actor.isActive &&
    actor.grants.some((g) => g.role === "teacher" && g.institutionId === c.institutionId);
  if (!theirs) return NOT_THERE;
  await withActor(actor.id, "teachers", (tx) =>
    tx.insert(circularRead).values({ circularId, userId: actor.id }).onConflictDoNothing(),
  );
  return done;
}
