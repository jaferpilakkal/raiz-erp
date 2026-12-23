import { createHash } from "node:crypto";
import { nomodOf } from "@/lib/nomod";
import { and, asc, eq, exists, inArray, isNotNull, isNull, max, ne, or, sql, type SQL } from "drizzle-orm";
import { sameFormat } from "@/lib/applications/admission-no";
import { today } from "@/lib/db/applications";
import { supabaseAdmin } from "@/lib/auth/supabase";
import { db, type Tx } from "@/lib/db/client";
import { feeYearColumns, keptYear, keptYearColumns } from "@/lib/db/fee-plan";
import { yearFees, yearsOf } from "@/lib/db/years";
import { hrStarted, standing } from "@/lib/db/hr/start";
import {
  academicYear,
  application,
  area,
  feePlan,
  feePlanLine,
  feeType,
  feeTypeAmount,
  grade,
  institution,
  nextGrade,
  program,
  staffAccess,
  staffEmployment,
  staffMember,
  transportRate,
  tuitionRate,
  userProfile,
} from "@/lib/db/schema";
import { withActor } from "@/lib/db/with-actor";
import type { AuthUser, Grant, Role } from "@/lib/authz";
import { endClassesOf } from "./divisions";
import { OPEN_STATUSES } from "./transitions";
import { checkReach, checkResult, distinct, managedBy } from "./staff-rules";
import { inScope, refreshDocumentsIn } from "@/lib/documents/refresh";
import { processAsset } from "@/lib/uploads/photo";
import { bitsOf, EVERY_MONTH, monthAt, monthOf, moveMonths, termMonthsOf, type FeeYear } from "@/lib/fees/terms";
import { formatGrade, formatMonth, formatYear } from "@/lib/format";
import { currentAndNext, MAX_YEAR_MONTHS, monthsIn, overlap } from "@/lib/years";
import {
  areasInput,
  copyFeesInput,
  copyYearFeesInput,
  feeTableInput,
  institutionInput,
  nextGradeInput,
  programsInput,
  receiptSettingsInput,
  staffMembersInput,
  transportInput,
  yearsInput,
  type AreasInput,
  type CopyFeesInput,
  type CopyYearFeesInput,
  type FeeTableInput,
  type InstitutionInput,
  type FeeTypesInput,
  type NextGradeInput,
  type ProgramsInput,
  type ReceiptSettingsInput,
  type StaffAccessInput,
  type StaffMembersInput,
  type TransportInput,
  type YearsInput,
} from "@/lib/validators/masters";

// Every save here is a change made behind the lock switch: one transaction, actor set, audit reason "unlock".
// A row this save changed may be printed on letters: those letters are refreshed, and their hash decides (ADR-008).
// Rows saved unchanged are skipped, since each form posts every row and a refresh of every letter costs seconds.

export type MasterResult = { ok: true; message?: string } | { ok: false; error: { code: string; message: string } };
const ok: MasterResult = { ok: true };
const fail = (code: string, message: string): MasterResult => ({ ok: false, error: { code, message } });

/** Whether `next` sets any column of `before` to another value. */
const changed = (before: Record<string, unknown>, next: Record<string, unknown>) =>
  Object.entries(next).some(([k, v]) => v !== undefined && before[k] !== v);

/**
 * DR-31: what prices a year's waiting forms is not taken away while they wait. Null when no waiting form matches
 * `priced`; else the refusal, naming them.
 */
async function waitingForms(tx: Tx, institutionId: string, yearId: string, priced: SQL): Promise<MasterResult | null> {
  const forms = await tx
    .select({ name: application.studentName, reference: application.reference })
    .from(application)
    .where(
      and(
        eq(application.institutionId, institutionId),
        eq(application.academicYearId, yearId),
        inArray(application.status, [...OPEN_STATUSES]),
        priced,
      ),
    )
    .orderBy(asc(application.submittedAt), asc(application.reference));
  if (!forms.length) return null;
  const named = forms.slice(0, 3).map((f) => `${f.name} (${f.reference})`);
  const more = forms.length > 3 ? ` and ${forms.length - 3} more` : "";
  return fail(
    "forms_waiting",
    `This cannot be removed or switched off while forms waiting are priced by it: ${named.join(", ")}${more}.`,
  );
}

/** The forms a fee type's amounts for these grades price: a selected type only those an officer added it to. */
const pricedByType = (tx: Tx, type: { id: string; appliesTo: string }, gradeIds: string[]) =>
  and(
    inArray(application.gradeId, gradeIds),
    type.appliesTo === "new_admissions" ? eq(application.admissionType, "new") : undefined,
    type.appliesTo === "selected"
      ? exists(
          tx
            .select({ id: feePlanLine.id })
            .from(feePlanLine)
            .where(
              and(
                eq(feePlanLine.feePlanId, application.feePlanId),
                eq(feePlanLine.feeTypeId, type.id),
                eq(feePlanLine.isRemoved, false),
              ),
            ),
        )
      : undefined,
  )!;

export async function saveFeeTable(actorId: string, input: FeeTableInput): Promise<MasterResult> {
  const { institutionId, academicYearId, tuition, amount } = feeTableInput.parse(input);
  const gradeIds = [...new Set([...Object.keys(tuition), ...Object.values(amount).flatMap((g) => Object.keys(g))])];
  return withActor(actorId, "unlock", async (tx) => {
    const run = gradeIds.length
      ? await tx
          .select({ id: grade.id, programId: grade.programId })
          .from(grade)
          .where(and(inArray(grade.id, gradeIds), eq(grade.institutionId, institutionId)))
      : [];
    if (run.length !== gradeIds.length)
      return fail("grade_not_run", "This institution does not run one of these grades.");
    const programOf = new Map(run.map((g) => [g.id, g.programId]));
    const typeIds = Object.keys(amount);
    const types = typeIds.length
      ? await tx
          .select({ id: feeType.id, appliesTo: feeType.appliesTo, isActive: feeType.isActive })
          .from(feeType)
          .where(
            and(
              inArray(feeType.id, typeIds),
              eq(feeType.institutionId, institutionId),
              eq(feeType.academicYearId, academicYearId),
            ),
          )
      : [];
    if (types.length !== typeIds.length)
      return fail("fee_type_mismatch", "A fee type belongs to another institution or year.");

    // only a figure that is there can be removed: the form posts an empty box for every other one
    const priced: SQL[] = [];
    const cleared = Object.entries(tuition)
      .filter(([, t]) => t.annualNew === null)
      .map(([g]) => g);
    if (cleared.length) {
      const gone = await tx
        .select({ gradeId: tuitionRate.gradeId })
        .from(tuitionRate)
        .where(and(eq(tuitionRate.academicYearId, academicYearId), inArray(tuitionRate.gradeId, cleared)));
      if (gone.length)
        priced.push(
          inArray(
            application.gradeId,
            gone.map((r) => r.gradeId),
          ),
        );
    }
    const kept = typeIds.length
      ? await tx.select().from(feeTypeAmount).where(inArray(feeTypeAmount.feeTypeId, typeIds))
      : [];
    for (const type of types.filter((t) => t.isActive)) {
      const gone = kept.filter((k) => k.feeTypeId === type.id && amount[type.id]![k.gradeId] === null);
      if (gone.length)
        priced.push(
          pricedByType(
            tx,
            type,
            gone.map((k) => k.gradeId),
          ),
        );
    }
    const waiting = priced.length && (await waitingForms(tx, institutionId, academicYearId, or(...priced)!));
    if (waiting) return waiting;

    for (const [gradeId, t] of Object.entries(tuition)) {
      if (t.annualNew === null || t.annualRereg === null) {
        await tx
          .delete(tuitionRate)
          .where(
            and(
              eq(tuitionRate.institutionId, institutionId),
              eq(tuitionRate.academicYearId, academicYearId),
              eq(tuitionRate.gradeId, gradeId),
            ),
          );
        continue;
      }
      const values = { annualNew: t.annualNew, annualRereg: t.annualRereg };
      await tx
        .insert(tuitionRate)
        .values({ institutionId, academicYearId, gradeId, programId: programOf.get(gradeId)!, ...values })
        .onConflictDoUpdate({
          target: [tuitionRate.institutionId, tuitionRate.academicYearId, tuitionRate.gradeId],
          set: values,
        });
    }
    for (const [feeTypeId, byGrade] of Object.entries(amount)) {
      for (const [gradeId, value] of Object.entries(byGrade)) {
        if (value === null)
          await tx
            .delete(feeTypeAmount)
            .where(and(eq(feeTypeAmount.feeTypeId, feeTypeId), eq(feeTypeAmount.gradeId, gradeId)));
        else
          await tx
            .insert(feeTypeAmount)
            .values({ feeTypeId, gradeId, amount: value })
            .onConflictDoUpdate({ target: [feeTypeAmount.feeTypeId, feeTypeAmount.gradeId], set: { amount: value } });
      }
    }
    return ok;
  });
}

/**
 * Screen 11's Fee types: each type's months or term, which reach forms not yet approved (a frozen plan keeps its own),
 * and "+ New fee type", a new column after the existing ones with one amount for the grades it applies to (ADR-038).
 */
export async function saveFeeTypes(actorId: string, input: FeeTypesInput): Promise<MasterResult> {
  const { institutionId, academicYearId, timing, on, add } = input;
  return withActor(actorId, "unlock", async (tx) => {
    const typeIds = [...new Set([...Object.keys(timing), ...Object.keys(on)])];
    const types = typeIds.length
      ? await tx
          .select({
            id: feeType.id,
            chargeBasis: feeType.chargeBasis,
            monthMask: feeType.monthMask,
            term: feeType.term,
            appliesTo: feeType.appliesTo,
            isActive: feeType.isActive,
          })
          .from(feeType)
          .where(
            and(
              inArray(feeType.id, typeIds),
              eq(feeType.institutionId, institutionId),
              eq(feeType.academicYearId, academicYearId),
            ),
          )
      : [];
    if (types.length !== typeIds.length)
      return fail("fee_type_mismatch", "A fee type belongs to another institution or year.");
    // the grades this institution runs: "All grades" means these, chosen ones must be among them
    const run = add
      ? (
          await tx
            .select({ id: grade.id })
            .from(grade)
            .innerJoin(program, eq(program.id, grade.programId))
            .where(and(eq(grade.institutionId, institutionId), eq(grade.isActive, true), eq(program.isActive, true)))
        ).map((g) => g.id)
      : [];
    if (add && add.grades !== "all" && !add.grades.every((g) => run.includes(g)))
      return fail("grade_not_run", "This institution does not run one of these grades.");

    // switched off, a type prices nothing: refused while its amounts price a waiting form
    const priced: SQL[] = [];
    for (const type of types.filter((t) => t.isActive && on[t.id] === false)) {
      const amounts = await tx.select().from(feeTypeAmount).where(eq(feeTypeAmount.feeTypeId, type.id));
      if (amounts.length)
        priced.push(
          pricedByType(
            tx,
            type,
            amounts.map((a) => a.gradeId),
          ),
        );
    }
    const waiting = priced.length && (await waitingForms(tx, institutionId, academicYearId, or(...priced)!));
    if (waiting) return waiting;

    for (const t of types) {
      const want = timing[t.id];
      // a monthly type has months, a one-time type a term (the table's checks); the other one is ignored
      const set = {
        isActive: on[t.id],
        ...(t.chargeBasis === "monthly"
          ? { monthMask: want?.months ?? t.monthMask }
          : { term: (want?.term ?? t.term) as number | null }),
      };
      if (changed(t, set)) await tx.update(feeType).set(set).where(eq(feeType.id, t.id));
    }
    if (!add) return ok;
    const [{ last }] = await tx
      .select({ last: max(feeType.sortOrder) })
      .from(feeType)
      .where(and(eq(feeType.institutionId, institutionId), eq(feeType.academicYearId, academicYearId)));
    const { grades, amount, ...type } = add;
    const [ft] = await tx
      .insert(feeType)
      .values({ ...type, institutionId, academicYearId, sortOrder: (last ?? 0) + 1 })
      .returning({ id: feeType.id });
    const gradeIds = grades === "all" ? run : grades;
    if (gradeIds.length)
      await tx.insert(feeTypeAmount).values(gradeIds.map((gradeId) => ({ feeTypeId: ft!.id, gradeId, amount })));
    return ok;
  });
}

export async function saveTransport(actorId: string, input: TransportInput): Promise<MasterResult> {
  const { institutionId, academicYearId, monthly, newArea } = transportInput.parse(input);
  if (newArea.name && newArea.monthly === null)
    return fail("monthly_required", "Enter the monthly fee for the new area.");
  return withActor(actorId, "unlock", async (tx) => {
    const rates = Object.entries(monthly);
    const own = await tx.select({ id: area.id }).from(area).where(eq(area.institutionId, institutionId));
    if (rates.some(([id]) => !own.some((a) => a.id === id)))
      return fail("area_mismatch", "An area belongs to another institution.");
    const cleared = rates.filter(([, fee]) => fee === null).map(([id]) => id);
    const gone = cleared.length
      ? await tx
          .select({ areaId: transportRate.areaId })
          .from(transportRate)
          .where(and(eq(transportRate.academicYearId, academicYearId), inArray(transportRate.areaId, cleared)))
      : [];
    if (gone.length) {
      const priced = and(
        eq(application.transportOptIn, true),
        inArray(
          application.areaId,
          gone.map((r) => r.areaId),
        ),
      )!;
      const waiting = await waitingForms(tx, institutionId, academicYearId, priced);
      if (waiting) return waiting;
    }
    if (newArea.name) {
      const mine = { institutionId, name: newArea.name };
      await tx.insert(area).values(mine).onConflictDoNothing();
      const [a] = await tx
        .select({ id: area.id, isActive: area.isActive })
        .from(area)
        .where(and(eq(area.institutionId, institutionId), eq(area.name, mine.name)));
      // switching an area on again is the super admin's, in its section of screen 10 (stage 5, decision 9)
      if (!a.isActive)
        return fail(
          "area_off",
          `${mine.name} is switched off. It is switched on again in Masters, under Transport areas.`,
        );
      rates.push([a.id, newArea.monthly]);
    }
    for (const [areaId, fee] of rates) {
      if (fee === null)
        await tx
          .delete(transportRate)
          .where(
            and(
              eq(transportRate.institutionId, institutionId),
              eq(transportRate.academicYearId, academicYearId),
              eq(transportRate.areaId, areaId),
            ),
          );
      else
        await tx
          .insert(transportRate)
          .values({ institutionId, academicYearId, areaId, monthlyFee: fee })
          .onConflictDoUpdate({
            target: [transportRate.institutionId, transportRate.academicYearId, transportRate.areaId],
            set: { monthlyFee: fee },
          });
    }
    return ok;
  });
}

const ASSET_LABEL = { logo: "logo", letterhead: "letterhead" } as const;
const ASSET_ERROR = {
  too_large: (k: string) => `The ${k} is larger than 2 MB.`,
  not_an_image: (k: string) => `The ${k} must be a JPEG, PNG or WebP image.`,
};
export type InstitutionFiles = { logo?: Buffer | null; letterhead?: Buffer | null };

/**
 * An institution record behind its switch, with its logo and letterhead (screen 10). Images are re-encoded and stored
 * under a name made from their content, so every letter version keeps printing the letterhead it was made with.
 * shortcut: an upload whose transaction then fails leaves an unused file; harmless, sweep it if storage ever matters.
 */
export async function saveInstitution(
  actorId: string,
  input: InstitutionInput,
  files: InstitutionFiles = {},
): Promise<MasterResult> {
  const { id, inUse, ...fields } = institutionInput.parse(input);
  if (id && !(await db().select({ id: institution.id }).from(institution).where(eq(institution.id, id))).length)
    return fail("not_found", "That institution no longer exists. Reload the page.");
  const institutionId = id ?? crypto.randomUUID();
  const paths: { logoPath?: string; letterheadPath?: string } = {};
  for (const kind of ["logo", "letterhead"] as const) {
    const bytes = files[kind];
    if (!bytes) continue;
    const r = await processAsset(bytes);
    if (!r.ok) return fail(r.reason, ASSET_ERROR[r.reason](ASSET_LABEL[kind]));
    const path = `institutions/${institutionId}/${kind}-${createHash("sha256").update(r.png).digest("hex").slice(0, 12)}.png`;
    const { error } = await supabaseAdmin()
      .storage.from("institution-assets")
      .upload(path, r.png, { contentType: "image/png", upsert: true });
    if (error) return fail("not_stored", `We could not store the ${ASSET_LABEL[kind]}. Please try again.`);
    paths[`${kind}Path`] = path;
  }
  return withActor(actorId, "unlock", async (tx) => {
    const next = { ...fields, ...paths };
    for (const o of await otherInstitutions(tx, institutionId))
      if (sameFormat(fields.admissionNoFormat, o.admissionNoFormat))
        return fail("format_taken", `${o.name} already numbers with ${o.admissionNoFormat}. Use another format.`);
    if (id) {
      const [before] = await tx.select().from(institution).where(eq(institution.id, id));
      // the short code names the Nomod keys in the hosting settings and the webhook's address (lib/nomod)
      if (before && before.shortCode !== next.shortCode && nomodOf(before.shortCode))
        return fail(
          "nomod_code",
          `${before.shortCode} takes payments online: its Nomod settings and webhook carry this short code. Change those first.`,
        );
      if (inUse && before && !before.isActive && !(await readyForForms(tx, id)))
        return fail(
          "not_ready",
          "Before it is switched on it needs a program with a grade, and tuition for that grade in a year that is open on the parent form.",
        );
      await tx
        .update(institution)
        .set({ ...next, isActive: inUse })
        .where(eq(institution.id, id));
      // where the school is stands on the live map only, on no document
      if (before && changed(before, { ...next, mapLat: undefined, mapLng: undefined }))
        await refreshDocumentsIn(tx, inScope.institution(id));
    } else {
      // a new institution numbers its receipts and credit notes like the first two (plan M10, decision 7)
      const formats = {
        receiptNoFormat: `${fields.shortCode}-T{T}-{YYYY}-{NNNN}`,
        creditNoteFormat: `${fields.shortCode}-CN-{YYYY}-{NNNN}`,
      };
      // it starts switched off: nothing of it is offered until it has a program and fees (DR-31)
      await tx.insert(institution).values({ id: institutionId, ...next, ...formats, isActive: false });
    }
    return ok;
  });
}

/** Whether a parent could apply to it: tuition, in a year open on the form, for a grade of a program, both on. */
async function readyForForms(tx: Tx, institutionId: string) {
  const [row] = await tx
    .select({ id: tuitionRate.id })
    .from(tuitionRate)
    .innerJoin(grade, eq(grade.id, tuitionRate.gradeId))
    .innerJoin(program, eq(program.id, grade.programId))
    .innerJoin(academicYear, eq(academicYear.id, tuitionRate.academicYearId))
    .where(
      and(
        eq(tuitionRate.institutionId, institutionId),
        eq(grade.isActive, true),
        eq(program.isActive, true),
        eq(academicYear.openOnForm, true),
      ),
    )
    .limit(1);
  return !!row;
}

/** Every institution row is locked first, in one order, and read again after: two saves at once cannot both pass. */
async function otherInstitutions(tx: Tx, institutionId: string) {
  await tx.select({ id: institution.id }).from(institution).orderBy(asc(institution.id)).for("no key update");
  return tx.select().from(institution).where(ne(institution.id, institutionId));
}

/**
 * Screen 10's Receipts box (F7): TRN, bank details, the money number formats and the year's first numbers. The next
 * number follows them. Another institution may number alike: each one's numbers are its own (ADR-027, note of stage 1).
 */
export async function saveReceiptSettings(actorId: string, input: ReceiptSettingsInput): Promise<MasterResult> {
  const { institutionId, year, ...fields } = receiptSettingsInput.parse(input);
  if (sameFormat(fields.receiptNoFormat, fields.creditNoteFormat))
    return fail("same_format", "Receipts and credit notes need different formats.");
  return withActor(actorId, "unlock", async (tx) => {
    if (year) {
      const { id, ...first } = year;
      const own = and(eq(academicYear.id, id), eq(academicYear.institutionId, institutionId));
      if (!(await tx.update(academicYear).set(first).where(own).returning({ id: academicYear.id })).length)
        return fail("not_found", "That academic year no longer exists. Reload the page.");
    }
    const saved = await tx
      .update(institution)
      .set(fields)
      .where(eq(institution.id, institutionId))
      .returning({ id: institution.id });
    return saved.length ? ok : fail("not_found", "That institution no longer exists. Reload the page.");
  });
}

/**
 * Screen 10's "Programs & grades" of one institution: names and orders of its own, "+ Grade" in a program and
 * "+ Program". The other institution's are never touched, whatever their names (ADR-048).
 */
export async function savePrograms(actorId: string, input: ProgramsInput): Promise<MasterResult> {
  const {
    institutionId,
    name,
    grade: gradeName,
    sequence,
    newGrade,
    newProgram,
    programOn,
    gradeOn,
  } = programsInput.parse(input);
  const added = Object.entries(newGrade).filter(([, g]) => g.name);
  if (added.some(([, g]) => g.sequence === null))
    return fail("sequence_required", "Enter the order for the new grade.");
  return withActor(actorId, "unlock", async (tx) => {
    const programs = await tx.select().from(program).where(eq(program.institutionId, institutionId));
    const grades = await tx.select().from(grade).where(eq(grade.institutionId, institutionId));
    const own = new Set([...programs, ...grades].map((r) => r.id));
    const posted = [name, gradeName, programOn, gradeOn].flatMap((r) => Object.keys(r));
    if ([...posted, ...added.map(([p]) => p)].some((id) => !own.has(id)))
      return fail("not_found", "A program or grade belongs to another institution.");
    const renamed = programs.filter((p) => changed(p, { name: name[p.id] })).map((p) => p.id);
    const moved = grades
      .filter((g) => changed(g, { name: gradeName[g.id], sequence: sequence[g.id] }))
      .map((g) => g.id);
    for (const id of renamed) await tx.update(program).set({ name: name[id] }).where(eq(program.id, id));
    for (const id of moved)
      await tx.update(grade).set({ name: gradeName[id], sequence: sequence[id] }).where(eq(grade.id, id));
    // switched on or off is printed on no document, so it refreshes none
    for (const p of programs.filter((p) => changed(p, { isActive: programOn[p.id] })))
      await tx.update(program).set({ isActive: programOn[p.id] }).where(eq(program.id, p.id));
    for (const g of grades.filter((g) => changed(g, { isActive: gradeOn[g.id] })))
      await tx.update(grade).set({ isActive: gradeOn[g.id] }).where(eq(grade.id, g.id));
    for (const [programId, g] of added)
      await tx.insert(grade).values({ institutionId, programId, name: g.name!, sequence: g.sequence! });
    if (newProgram.name) await tx.insert(program).values({ institutionId, name: newProgram.name });
    if (renamed.length || moved.length)
      await refreshDocumentsIn(tx, or(inScope.programs(renamed), inScope.grades(moved))!);
    return ok;
  });
}

/**
 * Screen 10's "Next grade" of one institution. Only what differs from what is kept is written and checked, so a grade
 * switched off since it was picked does not stop the others being saved.
 */
export async function saveNextGrades(actorId: string, input: NextGradeInput): Promise<MasterResult> {
  const { institutionId, next } = nextGradeInput.parse(input);
  return withActor(actorId, "unlock", async (tx) => {
    const grades = await tx
      .select({
        id: grade.id,
        institutionId: grade.institutionId,
        on: sql<boolean>`${grade.isActive} and ${program.isActive} and ${institution.isActive}`,
      })
      .from(grade)
      .innerJoin(program, eq(program.id, grade.programId))
      .innerJoin(institution, eq(institution.id, grade.institutionId));
    const kept = await tx.select().from(nextGrade).where(eq(nextGrade.institutionId, institutionId));
    const writes: (typeof nextGrade.$inferInsert)[] = [];
    for (const [gradeId, value] of Object.entries(next)) {
      if (!grades.some((g) => g.id === gradeId && g.institutionId === institutionId))
        return fail("not_found", "A grade belongs to another institution.");
      if (!value) continue;
      const nextGradeId = value === "leaves" ? null : value;
      if (kept.find((k) => k.gradeId === gradeId)?.nextGradeId === nextGradeId) continue;
      if (nextGradeId === gradeId) return fail("same_grade", "A grade cannot be its own next grade.");
      if (nextGradeId && !grades.some((g) => g.id === nextGradeId && g.on))
        return fail(
          "switched_off",
          "That grade, its program or its institution is switched off. Choose another next grade.",
        );
      writes.push({ gradeId, institutionId, nextGradeId });
    }
    for (const row of writes)
      await tx
        .insert(nextGrade)
        .values(row)
        .onConflictDoUpdate({ target: nextGrade.gradeId, set: { nextGradeId: row.nextGradeId } });
    return ok;
  });
}

/** Screen 10's "Transport areas" of one institution: their names and whether each is in use. An area is added with its price (`saveTransport`). */
export async function saveAreas(actorId: string, input: AreasInput): Promise<MasterResult> {
  const { institutionId, name, on } = areasInput.parse(input);
  return withActor(actorId, "unlock", async (tx) => {
    const areas = await tx.select().from(area).where(eq(area.institutionId, institutionId));
    if ([...Object.keys(name), ...Object.keys(on)].some((id) => !areas.some((a) => a.id === id)))
      return fail("area_mismatch", "An area belongs to another institution.");
    const renamed = areas.filter((a) => changed(a, { name: name[a.id] })).map((a) => a.id);
    for (const id of renamed) await tx.update(area).set({ name: name[id] }).where(eq(area.id, id));
    for (const a of areas.filter((a) => changed(a, { isActive: on[a.id] })))
      await tx.update(area).set({ isActive: on[a.id] }).where(eq(area.id, a.id));
    if (renamed.length) await refreshDocumentsIn(tx, inScope.areas(renamed, institutionId));
    return ok;
  });
}

/**
 * Why a year cannot get these months: one that an approved child has ticked would no longer be billed, or be in another
 * term, so its fees would not match when they are due. Null when it can. A month nobody has ticked is free to change.
 */
async function keptMonths(tx: Tx, yearId: string, next: FeeYear): Promise<string | null> {
  const plans = await tx
    .select({ ...keptYearColumns, mask: sql<number>`bit_or(${feePlanLine.monthMask})` })
    .from(feePlan)
    .innerJoin(feePlanLine, eq(feePlanLine.feePlanId, feePlan.id))
    .where(
      and(
        eq(feePlan.academicYearId, yearId),
        isNotNull(feePlan.frozenAt),
        eq(feePlanLine.isRemoved, false),
        ne(feePlanLine.chargeBasis, "one_time"),
      ),
    )
    .groupBy(feePlan.id);
  const lost = new Map<string, { term: number; children: number }>();
  for (const p of plans) {
    const own = keptYear(p);
    own.termMonths.forEach((months, t) => {
      for (const at of bitsOf(months & p.mask).map((b) => monthAt(b, own.startDate))) {
        const b = monthOf(at, next.startDate);
        if (b >= 0 && bitsOf(next.termMonths[t]!).includes(b)) continue;
        lost.set(at, { term: t + 1, children: (lost.get(at)?.children ?? 0) + 1 });
      }
    });
  }
  const [first] = [...lost].sort(([a], [b]) => a.localeCompare(b));
  if (!first) return null;
  const [at, { term, children }] = first;
  return (
    `${children === 1 ? "1 approved child has" : `${children} approved children have`} ${formatMonth(at)} ticked, ` +
    `so it stays a billed month of Term ${term}.`
  );
}

/** A year whose first day moved to another month: the ticks of its fee types and of forms not yet approved move along. */
async function followYear(tx: Tx, yearId: string, old: FeeYear, next: FeeYear) {
  const types = await tx
    .select({ id: feeType.id, mask: feeType.monthMask })
    .from(feeType)
    .where(and(eq(feeType.academicYearId, yearId), ne(feeType.monthMask, EVERY_MONTH)));
  for (const { id, mask } of types)
    await tx
      .update(feeType)
      .set({ monthMask: moveMonths(mask, old, next) })
      .where(eq(feeType.id, id));
  const lines = await tx
    .select({ id: feePlanLine.id, mask: feePlanLine.monthMask })
    .from(feePlanLine)
    .innerJoin(feePlan, eq(feePlan.id, feePlanLine.feePlanId))
    .where(and(eq(feePlan.academicYearId, yearId), isNull(feePlan.frozenAt), ne(feePlanLine.monthMask, EVERY_MONTH)));
  for (const { id, mask } of lines)
    await tx
      .update(feePlanLine)
      .set({ monthMask: moveMonths(mask, old, next) })
      .where(eq(feePlanLine.id, id));
}

/**
 * One institution's years (screen 10, ADR-048, ADR-050): their names, days, billed months, terms and the parent form
 * tick. A refusal names the year. The database refuses an overlap too, and one that would put a child in two years at
 * once. An approved child keeps the months of their plan; forms not yet approved follow the year.
 */
export async function saveAcademicYears(actorId: string, input: YearsInput): Promise<MasterResult> {
  const { institutionId, label, startDate, endDate, billed, term2, term3, open, newYear } = yearsInput.parse(input);
  const { label: newLabel, startDate: newStart, endDate: newEnd } = newYear;
  if (newLabel && (!newStart || !newEnd))
    return fail("dates_required", "Enter the first and last day of the new year.");
  return withActor(actorId, "unlock", async (tx) => {
    const before = await tx
      .select()
      .from(academicYear)
      .where(eq(academicYear.institutionId, institutionId))
      .orderBy(asc(academicYear.startDate))
      .for("update"); // an approval under way holds its year (approveApplication)
    const after = before.map((y) => {
      if (!label[y.id]) return y;
      const start = startDate[y.id] ?? y.startDate;
      const months = termMonthsOf(start, billed[y.id] ?? [], term2[y.id] ?? null, term3[y.id] ?? null);
      return {
        ...y,
        label: label[y.id]!,
        startDate: start,
        endDate: endDate[y.id] ?? y.endDate,
        termMonths: months?.join() === y.termMonths.join() ? y.termMonths : months, // the same array: not changed
        openOnForm: open[y.id] === "on",
      };
    });
    const added = newLabel
      ? {
          institutionId,
          label: newLabel,
          startDate: newStart!,
          endDate: newEnd!,
          termMonths: termMonthsOf(newStart!, newYear.billed, newYear.term2, newYear.term3),
          openOnForm: newYear.open === "on",
        }
      : null;
    const all = added ? [...after, added] : after;
    for (const [i, y] of all.entries()) {
      const name = formatYear(y.label);
      if (y.endDate <= y.startDate) return fail("dates", `${name}: the last day must be after the first day.`);
      if (monthsIn(y) > MAX_YEAR_MONTHS)
        return fail("too_long", `${name} is ${monthsIn(y)} months long. A year is at most ${MAX_YEAR_MONTHS} months.`);
      const other = all.slice(0, i).find((o) => overlap(o, y));
      if (other) return fail("overlap", `${formatYear(other.label)} and ${name} overlap. A day belongs to one year.`);
      if (!y.termMonths || y.termMonths[2] >= 2 ** monthsIn(y))
        return fail("months", `${name}: tick its billed months and choose the ones Terms 2 and 3 start in, in order.`);
    }
    const moved: string[] = [];
    for (const y of after) {
      const { id, termMonths, ...now } = y;
      const was = before.find((b) => b.id === id)!;
      const year: FeeYear = { startDate: now.startDate, termMonths: termMonths! };
      if (!changed(was, { ...now, termMonths })) continue;
      const refusal = await keptMonths(tx, id, year);
      if (refusal) return fail("months_used", `${formatYear(now.label)}: ${refusal}`);
      await tx
        .update(academicYear)
        .set({ ...now, ...year })
        .where(eq(academicYear.id, id));
      if (monthOf(now.startDate, was.startDate)) await followYear(tx, id, was, year);
      if (changed(was, { label: now.label, startDate: now.startDate, endDate: now.endDate })) moved.push(id);
    }
    if (added) await tx.insert(academicYear).values({ ...added, termMonths: added.termMonths! });
    if (moved.length) await refreshDocumentsIn(tx, inScope.years(moved)); // the year is the letter's title and on the cards
    return ok;
  });
}

/**
 * The Staff screen's save (screen 10; ADR-040 decisions 5 and 6): the person's Super Admin tick (a Super Admin's to
 * change) and their roles per institution, replacing the lines of the institutions the actor manages and leaving
 * every other line as it is. All rules are checked first, in one transaction, then the lines are written.
 */
export async function saveStaffAccess(actor: AuthUser, input: StaffAccessInput): Promise<MasterResult> {
  const { userId, superAdmin } = input;
  const grants = distinct(input.grants);
  const managed = await managedBy(actor);
  // a form that does not show the Super Admin tick posts none: for an institution admin that means "unchanged"
  const reach = checkReach(actor, managed, { superAdmin: actor.superAdmin ? false : superAdmin, grants });
  if (reach) return reach;
  return withActor(actor.id, "unlock", async (tx) => {
    // every Super Admin row is locked, so two demotions at once cannot both pass the "last one" rule
    const supers = await tx
      .select({ userId: userProfile.userId, isActive: userProfile.isActive })
      .from(userProfile)
      .where(eq(userProfile.role, "super_admin"))
      .orderBy(asc(userProfile.userId)) // one lock order, so two saves at once cannot deadlock
      .for("update");
    const [target] = await tx.select().from(userProfile).where(eq(userProfile.userId, userId)).for("update");
    if (!target) return fail("not_found", "That staff member no longer exists. Reload the page.");
    const wasSuper = target.role === "super_admin";
    if (wasSuper && !actor.superAdmin) return fail("forbidden", "Only a Super Admin changes a Super Admin.");
    const nextSuper = actor.superAdmin ? superAdmin : wasSuper;
    if (wasSuper && !nextSuper) {
      if (userId === actor.id) return fail("self_demotion", "You cannot take away your own Super Admin.");
      if (!supers.some((s) => s.userId !== userId && s.isActive))
        return fail("last_super_admin", "There must always be one active Super Admin.");
    }
    const current = await tx.select().from(staffAccess).where(eq(staffAccess.userId, userId));
    const kept = current.filter((g) => !managed.includes(g.institutionId)); // lines the actor does not manage
    const wanted = nextSuper ? [] : grants;
    if (userId === actor.id) {
      const dropsOwnAdmin = current.some(
        (g) =>
          g.role === "institution_admin" &&
          managed.includes(g.institutionId) &&
          !wanted.some((w) => w.institutionId === g.institutionId && w.role === g.role),
      );
      if (dropsOwnAdmin && !nextSuper) return fail("self_demotion", "You cannot take away your own admin role.");
    }
    const { employed, started } = await standing(userId, tx);
    const refused = await checkResult(
      { superAdmin: nextSuper, grants: [...kept, ...wanted] },
      tx,
      started || employed !== null,
    );
    if (refused) return refused;
    // a role needs somebody one of the institutions employs (B5); until HR starts a login may have no record yet
    if (wanted.length && employed === false)
      return fail("left", "This person works for neither institution now. HR makes them active again first.");
    if (wanted.length && employed === null && started)
      return fail("no_record", "This login has no staff record. Add the person in HR first, and give the role there.");

    if (nextSuper !== wasSuper)
      await tx
        .update(userProfile)
        .set({ role: nextSuper ? "super_admin" : null })
        .where(eq(userProfile.userId, userId));
    const has = (g: Grant) => current.some((c) => c.institutionId === g.institutionId && c.role === g.role);
    const mine = current.filter((c) => managed.includes(c.institutionId));
    for (const c of mine.filter((c) => !wanted.some((w) => w.institutionId === c.institutionId && w.role === c.role))) {
      await tx
        .delete(staffAccess)
        .where(
          and(
            eq(staffAccess.userId, userId),
            eq(staffAccess.institutionId, c.institutionId),
            eq(staffAccess.role, c.role),
          ),
        );
      // without the Teacher role there the class goes too, in this transaction: if it cannot, the role stays
      if (c.role === "teacher") await freeClasses(tx, userId, c.institutionId, today());
    }
    const add = wanted.filter((g) => !has(g));
    if (add.length) await tx.insert(staffAccess).values(add.map((g) => ({ userId, ...g })));
    return ok;
  });
}

/** The class places of the person whose login this is, at an institution or (null) everywhere; none for a login without a record. */
async function freeClasses(tx: Tx, userId: string, institutionId: string | null, day: string) {
  const [m] = await tx.select({ id: staffMember.id }).from(staffMember).where(eq(staffMember.userId, userId));
  if (m) await endClassesOf(tx, m.id, institutionId, day);
}

/** The Teacher role for a login at one institution (the teachers list, T2); one held already stays as it is. */
export async function giveTeacherRole(tx: Tx, userId: string, institutionId: string) {
  await tx.insert(staffAccess).values({ userId, institutionId, role: "teacher" }).onConflictDoNothing();
}

/**
 * The end of a person's work (HR's leaving, DR-56): their role lines at an institution, or (null) everywhere, and the
 * classes of the Teacher lines that go. `only` ends one role alone (Take off the list, T2). `staff_access` is written
 * here, so the others call this and do not delete. Answers how many lines went.
 */
export async function endRoles(tx: Tx, userId: string, institutionId: string | null, day: string, only?: Role) {
  const gone = await tx
    .delete(staffAccess)
    .where(
      and(
        eq(staffAccess.userId, userId),
        institutionId ? eq(staffAccess.institutionId, institutionId) : undefined,
        only ? eq(staffAccess.role, only) : undefined,
      ),
    )
    .returning({ institutionId: staffAccess.institutionId, role: staffAccess.role });
  for (const g of gone.filter((g) => g.role === "teacher")) await freeClasses(tx, userId, g.institutionId, day);
  return gone.length;
}

/**
 * A centre's class teachers by name alone; a row of another centre, or a staff record of HR, is left alone. Never
 * deleted, only off. The page goes once HR has joined the names to their records (plan M18, decision 10).
 */
export async function saveStaffMembers(actorId: string, input: StaffMembersInput): Promise<MasterResult> {
  const { institutionId, name, active, newMember } = staffMembersInput.parse(input);
  return withActor(actorId, "unlock", async (tx) => {
    if (await hrStarted(tx)) return fail("started", "Staff are added in HR now.");
    for (const [memberId, fullName] of Object.entries(name)) {
      const [here] = await tx
        .update(staffEmployment)
        .set({ isActive: active.includes(memberId) })
        .where(
          and(
            eq(staffEmployment.staffId, memberId),
            eq(staffEmployment.institutionId, institutionId),
            isNull(staffEmployment.joinedOn),
          ),
        )
        .returning({ id: staffEmployment.id });
      if (here) await tx.update(staffMember).set({ fullName }).where(eq(staffMember.id, memberId));
    }
    if (newMember.name) {
      const [{ id: staffId }] = await tx.insert(staffMember).values({ fullName: newMember.name }).returning({ id: staffMember.id }); // prettier-ignore
      await tx.insert(staffEmployment).values({ staffId, institutionId });
    }
    return ok;
  });
}

/**
 * "Copy this year's fees" (Y1, DR-09): the institution's current year's tuition, fee types with their amounts and months,
 * and each area's bus price into its next year, which has none of them yet. Its grades and areas are the same rows.
 */
export async function copyYearFees(actorId: string, input: CopyYearFeesInput): Promise<MasterResult> {
  const { institutionId } = copyYearFeesInput.parse(input);
  return withActor(actorId, "copy_fees", async (tx) => {
    // locked, so two copies at once cannot both find the next year empty
    await tx
      .select({ id: institution.id })
      .from(institution)
      .where(eq(institution.id, institutionId))
      .for("no key update");
    const { current, next } = currentAndNext(await yearsOf([institutionId], tx), today());
    if (!current || !next) return fail("no_year", "There is no current year and next year to copy between.");
    const fees = await yearFees(institutionId, tx);
    if (fees.get(next.id)!.any) return fail("already_has_fees", `${formatYear(next.label)} already has fees.`);
    if (!fees.get(current.id)!.any) return fail("no_fees", `${formatYear(current.label)} has no fees to copy.`);
    const into = { academicYearId: next.id };

    const tuition = await tx.select().from(tuitionRate).where(eq(tuitionRate.academicYearId, current.id));
    if (tuition.length) await tx.insert(tuitionRate).values(tuition.map((t) => ({ ...t, id: undefined, ...into })));

    const types = await tx.select().from(feeType).where(eq(feeType.academicYearId, current.id));
    for (const { id: fromId, ...type } of types) {
      const [{ id }] = await tx
        .insert(feeType)
        .values({ ...type, ...into, monthMask: moveMonths(type.monthMask, current, next) })
        .returning({ id: feeType.id });
      const amounts = await tx.select().from(feeTypeAmount).where(eq(feeTypeAmount.feeTypeId, fromId));
      if (amounts.length) await tx.insert(feeTypeAmount).values(amounts.map((a) => ({ ...a, feeTypeId: id })));
    }

    const zones = await tx.select().from(transportRate).where(eq(transportRate.academicYearId, current.id));
    if (zones.length) await tx.insert(transportRate).values(zones.map((z) => ({ ...z, id: undefined, ...into })));
    return ok;
  });
}

/**
 * "Copy fees from another institution": tuition, fee types with amounts and zones, from the other institution's year of
 * the same name into this one's, which has none yet.
 */
export async function copyFees(actorId: string, input: CopyFeesInput): Promise<MasterResult> {
  const { fromInstitutionId: from, toInstitutionId: to, academicYearId: year } = copyFeesInput.parse(input);
  return withActor(actorId, "copy_fees", async (tx) => {
    const [t, f, z] = await Promise.all(
      [tuitionRate, feeType, transportRate].map((table) =>
        tx
          .select({ id: table.id })
          .from(table)
          .where(and(eq(table.institutionId, to), eq(table.academicYearId, year)))
          .limit(1),
      ),
    );
    if (t.length || f.length || z.length)
      return fail("already_has_fees", "This institution already has fees for this year.");
    const [into] = await tx
      .select({ label: academicYear.label, ...feeYearColumns })
      .from(academicYear)
      .where(and(eq(academicYear.id, year), eq(academicYear.institutionId, to)));
    if (!into) return fail("not_found", "Choose one of this institution's years.");
    const [theirs] = await tx
      .select({ id: academicYear.id, ...feeYearColumns })
      .from(academicYear)
      .where(and(eq(academicYear.label, into.label), eq(academicYear.institutionId, from)));
    if (!theirs) return fail("no_year", `The other institution has no year ${formatYear(into.label)} to copy from.`);

    // Each institution has its own grades and areas (ADR-048): a fee goes to the grade of the same name, and one without
    // it stays behind and is told; a transport price brings its area, as adding one in Fees does.
    const gradesAt = (institutionId: string) =>
      tx
        .select({ id: grade.id, programId: grade.programId, name: grade.name, program: program.name })
        .from(grade)
        .innerJoin(program, eq(program.id, grade.programId))
        .where(eq(grade.institutionId, institutionId));
    const [gradesFrom, gradesTo, programsTo] = [
      await gradesAt(from),
      await gradesAt(to),
      await tx.select({ name: program.name }).from(program).where(eq(program.institutionId, to)),
    ];
    const left = new Set<string>();
    const gradeTo = (id: string) => {
      const was = gradesFrom.find((g) => g.id === id)!;
      const mine = gradesTo.find((g) => g.program === was.program && g.name === was.name);
      const run = programsTo.some((p) => p.name === was.program);
      if (!mine) left.add(run ? `${was.program} ${formatGrade(was.name)}` : was.program);
      return mine;
    };
    const tuition = (await tx.select().from(tuitionRate).where(eq(tuitionRate.academicYearId, theirs.id))).flatMap(
      ({ annualNew, annualRereg, gradeId }) => {
        const g = gradeTo(gradeId);
        const at = { institutionId: to, academicYearId: year };
        return g ? [{ ...at, programId: g.programId, gradeId: g.id, annualNew, annualRereg }] : [];
      },
    );
    if (tuition.length) await tx.insert(tuitionRate).values(tuition);

    const types = await tx.select().from(feeType).where(eq(feeType.academicYearId, theirs.id));
    for (const { id: fromId, ...type } of types) {
      const [{ id }] = await tx
        .insert(feeType)
        .values({
          ...type,
          monthMask: moveMonths(type.monthMask, theirs, into),
          institutionId: to,
          academicYearId: year,
        })
        .returning({ id: feeType.id });
      const amounts = (await tx.select().from(feeTypeAmount).where(eq(feeTypeAmount.feeTypeId, fromId))).flatMap(
        ({ gradeId, amount }) => {
          const g = gradeTo(gradeId);
          return g ? [{ feeTypeId: id, gradeId: g.id, amount }] : [];
        },
      );
      if (amounts.length) await tx.insert(feeTypeAmount).values(amounts);
    }

    const zones = await tx
      .select({ name: area.name, monthlyFee: transportRate.monthlyFee })
      .from(transportRate)
      .innerJoin(area, eq(area.id, transportRate.areaId))
      .where(eq(transportRate.academicYearId, theirs.id));
    if (zones.length) {
      await tx
        .insert(area)
        .values(zones.map((z) => ({ institutionId: to, name: z.name })))
        .onConflictDoNothing();
      const own = await tx.select({ id: area.id, name: area.name }).from(area).where(eq(area.institutionId, to));
      await tx.insert(transportRate).values(
        zones.map((z) => ({
          institutionId: to,
          academicYearId: year,
          areaId: own.find((a) => a.name === z.name)!.id,
          monthlyFee: z.monthlyFee,
        })),
      );
    }
    if (left.size)
      return {
        ok: true,
        message: `Copied. Left out, because this institution has none by that name: ${[...left].join(", ")}.`,
      };
    return ok;
  });
}
