import { and, eq } from "drizzle-orm";
import { newReference } from "@/lib/applications/reference";
import { academicYear, application, grade, institution } from "@/lib/db/schema";
import { withActor } from "@/lib/db/with-actor";
import type { ApplicationInput } from "@/lib/validators/application";

export type SubmitResult =
  | { ok: true; id: string; reference: string }
  | { ok: false; error: { code: "no_open_year" | "unavailable"; message: string } };

export const photoPathFor = (id: string) => `applications/${id}/photo.jpg`;

/**
 * Stores one submitted form. actorId is null for the public form (the audit log then records "system / public_form").
 * `id` is chosen by the caller so the photo can be stored under it first; photoPath says whether one was stored.
 */
export async function submitApplication(
  actorId: string | null,
  source: "public_form" | "manual",
  id: string,
  input: ApplicationInput,
  photoPath: string | null,
): Promise<SubmitResult> {
  return withActor(actorId, source, async (tx) => {
    const [year] = await tx.select({ id: academicYear.id }).from(academicYear).where(eq(academicYear.isCurrent, true));
    if (!year) return { ok: false, error: { code: "no_open_year", message: "Admissions are not open yet." } };

    // The composite FKs also enforce institution ⟷ program ⟷ grade; this adds "still active" with a friendly message.
    const [ok] = await tx
      .select({ id: grade.id })
      .from(grade)
      .innerJoin(institution, eq(institution.id, input.institutionId))
      .where(and(eq(grade.id, input.gradeId), eq(grade.isActive, true), eq(institution.isActive, true)));
    if (!ok) return { ok: false, error: { code: "unavailable", message: "That grade is not open for admission." } };

    const { institutionId, ...rest } = input;
    for (let attempt = 0; ; attempt++) {
      const reference = newReference();
      try {
        // savepoint: a reference collision must not abort the whole transaction
        await tx.transaction((sp) =>
          sp.insert(application).values({
            ...rest,
            id,
            reference,
            institutionId,
            academicYearId: year.id,
            source,
            submittedByUserId: actorId,
            photoPath,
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
}
