// Screen 12: Change status and the student record. M8 brought the photo, which the ID card and the letter print.
import { createHash } from "node:crypto";
import { and, eq, inArray, sql } from "drizzle-orm";
import { studentsExport } from "@/lib/applications/export";
import { renderList, type ExportFormat } from "@/lib/export";
import { STATUS_LABEL } from "@/lib/applications/labels";
import type { AuthUser } from "@/lib/authz";
import { supabaseAdmin } from "@/lib/auth/supabase";
import { db, type Tx } from "@/lib/db/client";
import { area, enrolment, exportLog, feePlan, feePlanLine, guardian, student } from "@/lib/db/schema";
import { keptYear, keptYearColumns } from "@/lib/db/fee-plan";
import type { StudentFilters } from "@/lib/db/students";
import { withActor } from "@/lib/db/with-actor";
import { inScope, refreshDocumentsIn } from "@/lib/documents/refresh";
import { billedMonths, monthsTo } from "@/lib/fees/terms";
import { formatDate } from "@/lib/format";
import { processPhoto } from "@/lib/uploads/photo";
import { DOCUMENTS, docColumn, type DocumentParts } from "@/lib/validators/documents";
import type { ChangeStatusInput, RecordSave, RecordSection } from "@/lib/validators/students";
import { PHOTO_ERROR } from "./applications";
import { recordPlanChange } from "./collection/fees";
import { pgError } from "./form";
import { ENROLMENT_MOVES, fromsOf } from "./transitions";
import { docColumns, dropParts, joinDocuments, removeDocuments, storeDocuments } from "./uploads";

export type StudentResult =
  { ok: true } | { ok: false; error: { code: string; message: string; fields?: Record<string, string> } };
const NO_AREA = "Choose an area from the list.";
const fail = (code: string, message: string, fields?: Record<string, string>): StudentResult => ({
  ok: false,
  error: { code, message, ...(fields && { fields }) },
});

/**
 * A student's photo (requirements §4.9: a card made without one regenerates when it arrives). Re-encoded as at
 * submission and stored under a name made from its content, so every earlier version keeps printing the photo it was
 * made with; then every document of the student gets a new version with reason "photo" where it prints the photo. The
 * upload control comes with M9's student record (owner decision, 18 Nov 2026), which authorizes before calling this.
 * shortcut: an upload whose transaction then fails leaves an unused file; harmless, sweep it if storage ever matters.
 */
export async function saveStudentPhoto(
  actorId: string,
  { studentId, institutionId }: { studentId: string; institutionId: string },
  bytes: Buffer,
): Promise<StudentResult> {
  if (!(await db().select({ id: student.id }).from(student).where(eq(student.id, studentId))).length)
    return fail("not_found", "This student is not available to you.");
  const r = await processPhoto(bytes);
  if (!r.ok) return fail(r.reason, PHOTO_ERROR[r.reason]);
  const path = `students/${studentId}/photo-${createHash("sha256").update(r.jpeg).digest("hex").slice(0, 12)}.jpg`;
  const { error } = await supabaseAdmin()
    .storage.from("photos")
    .upload(path, r.jpeg, { contentType: "image/jpeg", upsert: true });
  if (error) return fail("photo_not_stored", "We could not store the photo. Please try again.");
  return withActor(actorId, "unlock", async (tx) => {
    await tx.update(student).set({ photoPath: path }).where(eq(student.id, studentId));
    await refreshDocumentsIn(tx, inScope.student(studentId, institutionId), "photo");
    return { ok: true } as const;
  });
}

/**
 * The student's documents behind the switch (screen 12; "B, view and add", owner, 7 Dec 2026): each chosen document's
 * files joined into one PDF under `students/<id>/`. The old file is kept: it may be the form's, which screen 5 still
 * shows as the parent sent it (ADR-038). A document not chosen keeps its file.
 */
export async function saveStudentDocuments(
  actorId: string,
  studentId: string,
  doc: DocumentParts,
): Promise<StudentResult> {
  const [s] = await db().select().from(student).where(eq(student.id, studentId));
  if (!s) return fail("not_found", "This student is not available to you.");
  const kept = DOCUMENTS.flatMap((d) => s[docColumn(d.key)] ?? []); // same content, same name: never cleaned up
  const joined = await joinDocuments(`students/${studentId}`, doc);
  if (!joined.ok) return fail("invalid", joined.message, { [joined.field]: joined.message });
  if (!(await storeDocuments(joined.docs, kept)))
    return fail("document_not_stored", "We could not store the documents. Please try again.");
  try {
    await withActor(actorId, "unlock", (tx) =>
      tx.update(student).set(docColumns(joined.docs)).where(eq(student.id, studentId)),
    );
  } catch (e) {
    await removeDocuments(joined.docs.map((d) => d.path).filter((p) => !kept.includes(p)));
    throw e;
  }
  await dropParts(joined.docs);
  return { ok: true };
}

/**
 * A withdrawal's fee effect (plan M13, decision 10): every monthly and tuition row of the frozen plan loses the months
 * after the effective date's month (that month is still charged; one-time rows stay), the plan's version moves, one
 * note says so, and the letter rule runs. The enrolment is locked by the status update; the plan is locked here, the
 * order collectPayment takes, before anything is written.
 */
async function untickAfter(
  tx: Tx,
  actorId: string,
  e: { id: string; feePlanId: string },
  date: string,
  reason: string | null,
) {
  const [fp] = await tx
    .select({ frozenAt: feePlan.frozenAt, ...keptYearColumns })
    .from(feePlan)
    .where(eq(feePlan.id, e.feePlanId))
    .for("update");
  if (!fp?.frozenAt) return;
  const year = keptYear(fp);
  const keep = monthsTo(date, year.startDate);
  // in the last billed month or later every month is still charged: nothing to untick, so no version, note or letter
  if (!(billedMonths(year.termMonths) & ~keep)) return;
  await tx
    .update(feePlanLine)
    .set({ monthMask: sql`${feePlanLine.monthMask} & ${keep}` })
    .where(and(eq(feePlanLine.feePlanId, e.feePlanId), sql`${feePlanLine.chargeBasis} <> 'one_time'`));
  const month = new Date(`${date}T00:00:00Z`).toLocaleDateString("en-GB", { month: "long", timeZone: "UTC" });
  const what = keep === 0 ? "all months unticked" : `months after ${month} unticked`;
  await recordPlanChange(tx, actorId, e, `Withdrawn from ${formatDate(date)}: ${what}`, reason);
}

/**
 * Change status (screen 12, data-model §4): one UPDATE … WHERE version and status allow it, so a double click or a
 * stale page cannot apply twice. Withdrawn takes the student with it and unticks the plan's months after its date (a withdrawal refreshes the letter).
 */
export async function changeStatus(actorId: string, input: ChangeStatusInput): Promise<StudentResult> {
  const { id, version, status: to, effectiveDate, reason } = input;
  return withActor(actorId, "change_status", async (tx) => {
    const [moved] = await tx
      .update(enrolment)
      .set({
        status: to,
        statusReason: reason,
        statusEffectiveDate: effectiveDate,
        version: sql`${enrolment.version} + 1`,
      })
      .where(
        and(
          eq(enrolment.id, id),
          eq(enrolment.version, version),
          inArray(enrolment.status, fromsOf(ENROLMENT_MOVES, to)),
        ),
      )
      .returning({
        studentId: enrolment.studentId,
        feePlanId: enrolment.feePlanId,
      });
    if (moved) {
      // shortcut: one enrolment per student in Phase 1, so nothing else keeps them active; revisit with promotion
      if (to === "withdrawn")
        await tx
          .update(student)
          .set({ status: "withdrawn" })
          .where(and(eq(student.id, moved.studentId), eq(student.status, "active")));
      if (to === "withdrawn") await untickAfter(tx, actorId, { id, ...moved }, effectiveDate, reason);
      return { ok: true } as const;
    }
    const [cur] = await tx
      .select({ status: enrolment.status, version: enrolment.version })
      .from(enrolment)
      .where(eq(enrolment.id, id));
    if (!cur) return fail("not_found", "This student is not available to you.");
    if (cur.version !== version)
      return fail("stale", "Someone else changed this student since you opened it. Reload the page to see it.");
    const article = /^[AEIOU]/.test(STATUS_LABEL[cur.status]) ? "An" : "A";
    return fail("not_allowed", `${article} ${STATUS_LABEL[cur.status]} student cannot move to ${STATUS_LABEL[to]}.`);
  });
}

/**
 * A section of the student record saved behind the switch (data-model §6 saveUnlocked): the student's `version` guards
 * the whole record, the audit entry carries reason "unlock", and every document of the student that prints a changed
 * detail gets a new version (a name, parent or area change: the M8 hand-over).
 */
export async function saveStudentSection<S extends RecordSection>(
  actorId: string,
  enrolmentId: string,
  section: S,
  input: RecordSave[S],
): Promise<StudentResult> {
  return withActor(actorId, "unlock", async (tx) => {
    const [e] = await tx
      .select({
        studentId: enrolment.studentId,
        transport: enrolment.transportOptIn,
        institutionId: enrolment.institutionId,
        areaId: student.areaId,
      })
      .from(enrolment)
      .innerJoin(student, eq(student.id, enrolment.studentId))
      .where(eq(enrolment.id, enrolmentId));
    if (!e) return fail("not_found", "This student is not available to you.");
    const { version, ...d } = input as RecordSave[RecordSection];
    const relation = section === "father" || section === "mother" ? (section as "father" | "mother") : null;
    const parent = relation ? (d as Record<string, string | null>) : null;
    if (relation && parent && !parent[`${relation}Name`]) {
      // details without a name cannot be kept (a guardian is a named person): say so rather than drop them
      if (Object.values(parent).some(Boolean)) {
        const message = `Enter the ${relation}'s name, or clear every field to remove ${relation === "father" ? "him" : "her"}`;
        return fail("invalid", message, { [`${relation}Name`]: message });
      }
      // a parent may be removed only while the other one is on record (the form needs one of them)
      const other = relation === "father" ? "mother" : "father";
      const [kept] = await tx
        .select({ id: guardian.id })
        .from(guardian)
        .where(and(eq(guardian.studentId, e.studentId), eq(guardian.relation, other)));
      if (!kept) {
        const message = "Enter the father or mother's name";
        return fail("invalid", message, { [`${relation}Name`]: message });
      }
    }
    const person = section === "student" ? studentColumns(d as RecordSave["student"]) : {};
    const school = section === "school" ? (d as RecordSave["school"]) : null;
    const { pickupPoint, ...schoolColumns } = school ?? { pickupPoint: undefined };
    // an area of this institution's own list (ADR-048), or the one the child already has
    if (school?.areaId && school.areaId !== e.areaId) {
      const [own] = await tx
        .select({ id: area.id })
        .from(area)
        .where(and(eq(area.id, school.areaId), eq(area.institutionId, e.institutionId)));
      if (!own) return fail("invalid", NO_AREA, { areaId: NO_AREA });
    }
    let saved: { id: string } | undefined;
    try {
      [saved] = await tx.transaction((sp) =>
        sp
          .update(student)
          .set({ ...person, ...schoolColumns, version: sql`${student.version} + 1` })
          .where(and(eq(student.id, e.studentId), eq(student.version, version)))
          .returning({ id: student.id }),
      );
    } catch (err) {
      const { code, constraint } = pgError(err);
      if (code !== "23503" || !constraint.includes("area")) throw err;
      return fail("invalid", NO_AREA, { areaId: NO_AREA });
    }
    if (!saved) return fail("stale", "Someone else saved this student since you opened it. Reload the page to see it.");
    if (school)
      await tx
        .update(enrolment)
        .set({ pickupPoint: e.transport ? (pickupPoint ?? school.villaDetails) : null })
        .where(eq(enrolment.id, enrolmentId));
    if (relation && parent) {
      const p = (k: string) => parent[`${relation}${k}`] ?? null;
      const name = p("Name");
      const where = and(eq(guardian.studentId, e.studentId), eq(guardian.relation, relation));
      if (!name) await tx.delete(guardian).where(where);
      else {
        const row = {
          fullName: name,
          profession: p("Profession"),
          mobile: p("Mobile"),
          whatsapp: p("Whatsapp"),
          email: p("Email"),
        };
        await tx
          .insert(guardian)
          .values({ studentId: e.studentId, relation, ...row })
          .onConflictDoUpdate({ target: [guardian.studentId, guardian.relation], set: row });
      }
    }
    await refreshDocumentsIn(tx, inScope.student(e.studentId, e.institutionId), "change");
    return { ok: true } as const;
  });
}

/** Screen 5's field names → the student's own columns (as `studentFromForm` maps them at approval). */
const studentColumns = ({ studentName, ...rest }: Omit<RecordSave["student"], "version">) => ({
  fullName: studentName,
  ...rest,
  emiratesId: rest.emiratesId ?? null,
  emiratesIdValidTo: rest.emiratesIdValidTo ?? null,
  whatsapp: rest.whatsapp ?? null,
});

/** Screen 12's Export, recorded in export_log like every staff export (standards §1.6). */
export async function exportStudents(user: AuthUser, f: StudentFilters, format: ExportFormat = "csv"): Promise<Buffer> {
  const list = await studentsExport(user, f);
  const file = await renderList(format, list);
  await withActor(user.id, "export", (tx) =>
    tx
      .insert(exportLog)
      .values({ actorUserId: user.id, what: "students_csv", filters: { ...f, format }, rowCount: list.rows.length }),
  );
  return file;
}
