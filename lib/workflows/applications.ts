import { createHash } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { applicationsExport } from "@/lib/applications/export";
import { renderList, type ExportFormat } from "@/lib/export";
import { newReference } from "@/lib/applications/reference";
import { supabaseAdmin } from "@/lib/auth/supabase";
import type { AuthUser } from "@/lib/authz";
import { today, type Filters } from "@/lib/db/applications";
import { formYears } from "@/lib/db/years";
import { application, area, exportLog, grade, institution, institutionProgram, program } from "@/lib/db/schema";
import { withActor } from "@/lib/db/with-actor";
import { processPhoto } from "@/lib/uploads/photo";
import type { ApplicationInput } from "@/lib/validators/application";
import type { DocumentKey, DocumentParts } from "@/lib/validators/documents";
import { docColumns, dropParts, joinDocuments, removeDocuments, storeDocuments } from "./uploads";

type SubmitError = {
  code:
    | "no_open_year"
    | "year_required"
    | "unavailable"
    | "too_large"
    | "not_an_image"
    | "photo_not_stored"
    | "document_not_stored";
  message: string;
  field?: "year" | "photo" | "gradeId" | "areaId" | `doc.${DocumentKey}`;
};
export type SubmitResult = { ok: true; id: string; reference: string } | { ok: false; error: SubmitError };

/** Where a form's photo lives (public form and screen 5): named from its content, so a replacement is a new object. */
export const photoPathFor = (id: string, jpeg: Buffer) =>
  `applications/${id}/photo-${createHash("sha256").update(jpeg).digest("hex").slice(0, 12)}.jpg`;

export const PHOTO_ERROR = {
  too_large: "The photo is larger than 2 MB. Choose a smaller one.",
  not_an_image: "The photo must be a JPEG, PNG or WebP image.",
} as const;

const fail = (code: SubmitError["code"], message: string, field?: SubmitError["field"]): SubmitResult => ({
  ok: false,
  error: { code, message, field },
});

/**
 * Stores one submitted form, with its photo (re-encoded, then uploaded to the private bucket) when one was sent, and
 * its documents (each one's staged parts joined into one PDF; the parts dropped after the commit).
 * actorId is null for the public form (the audit log then records "system / public_form").
 * shortcut: a crash between the upload and the commit leaves an orphan photo with no row; the M9 retention job
 * should sweep `applications/<id>/` folders that have no application.
 */
export async function submitApplication(
  actorId: string | null,
  source: "public_form" | "manual",
  { year: yearName, ...input }: ApplicationInput,
  photo: Buffer | null,
  parts?: DocumentParts,
): Promise<SubmitResult> {
  // the chosen institution's own year: the one the form names, or its only open one
  const years = (await formYears([input.institutionId], source === "manual", today())).filter(
    (y) => !yearName || y.label === yearName,
  );
  if (years.length > 1) return fail("year_required", "Choose the school year.", "year");
  const [year] = years;
  if (!year) return fail("no_open_year", "The admission form is closed for this institution.");

  const id = crypto.randomUUID();
  const jpeg = photo ? await processPhoto(photo) : null; // decode before opening a transaction
  if (jpeg && !jpeg.ok) return fail(jpeg.reason, PHOTO_ERROR[jpeg.reason], "photo");
  const photoPath = jpeg?.ok ? photoPathFor(id, jpeg.jpeg) : null;
  const joined = parts ? await joinDocuments(`applications/${id}`, parts) : { ok: true as const, docs: [] };
  if (!joined.ok) return fail("document_not_stored", joined.message, joined.field);
  let uploaded = false;
  let stored = false;
  const removeStored = async () => {
    if (uploaded && photoPath) await supabaseAdmin().storage.from("photos").remove([photoPath]);
    if (stored) await removeDocuments(joined.docs.map((d) => d.path));
  };

  try {
    const result = await withActor(actorId, source, async (tx): Promise<SubmitResult> => {
      // Institution ⟷ program ⟷ grade (also enforced by composite FKs) and "still active", with a friendly message.
      const [open] = await tx
        .select({ id: grade.id })
        .from(grade)
        .innerJoin(program, eq(program.id, grade.programId))
        .innerJoin(
          institutionProgram,
          and(eq(institutionProgram.programId, program.id), eq(institutionProgram.institutionId, input.institutionId)),
        )
        .innerJoin(institution, eq(institution.id, institutionProgram.institutionId))
        .where(
          and(
            eq(grade.id, input.gradeId),
            eq(grade.programId, input.programId),
            eq(grade.isActive, true),
            eq(program.isActive, true),
            eq(institution.isActive, true),
          ),
        );
      if (!open) return fail("unavailable", "That grade is not open for admission.", "gradeId");
      const [zone] = await tx
        .select({ id: area.id })
        .from(area)
        .where(and(eq(area.id, input.areaId), eq(area.isActive, true)));
      if (!zone) return fail("unavailable", "Choose an area from the list.", "areaId");

      if (jpeg?.ok && photoPath) {
        const { error } = await supabaseAdmin()
          .storage.from("photos")
          .upload(photoPath, jpeg.jpeg, { contentType: "image/jpeg" });
        if (error) return fail("photo_not_stored", "We could not store the photo. Please try again.", "photo");
        uploaded = true;
      }
      if (joined.docs.length) {
        if (!(await storeDocuments(joined.docs)))
          return fail("document_not_stored", "We could not store the documents. Please try again.");
        stored = true;
      }

      for (let attempt = 0; ; attempt++) {
        const reference = newReference();
        try {
          // savepoint: a reference collision must not abort the whole transaction
          await tx.transaction((sp) =>
            sp.insert(application).values({
              ...input,
              id,
              reference,
              academicYearId: year.id,
              source,
              submittedByUserId: actorId,
              photoPath,
              ...docColumns(joined.docs),
            }),
          );
          return { ok: true, id, reference };
        } catch (e) {
          const err = e as { code?: string; cause?: { code?: string; constraint_name?: string } };
          const code = err.code ?? err.cause?.code;
          const collision = code === "23505" && String(err.cause?.constraint_name ?? "").includes("reference");
          if (!collision || attempt >= 4) throw e;
        }
      }
    });
    if (!result.ok) await removeStored();
    else await dropParts(joined.docs);
    return result;
  } catch (e) {
    await removeStored();
    throw e;
  }
}

/** The submissions export (CSV, Excel or PDF) for the caller's institutions, recorded in export_log (who, which filters and format, how many rows). */
export async function exportApplications(user: AuthUser, f: Filters, format: ExportFormat = "csv"): Promise<Buffer> {
  const list = await applicationsExport(user, f);
  const file = await renderList(format, list);
  await withActor(user.id, "export", (tx) =>
    tx
      .insert(exportLog)
      .values({ actorUserId: user.id, what: "submissions_csv", filters: { ...f, format }, rowCount: list.rows.length }),
  );
  return file;
}
