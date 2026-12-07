import { createHash } from "node:crypto";
import { and, asc, eq, inArray, max, ne } from "drizzle-orm";
import { sameFormat } from "@/lib/applications/admission-no";
import { supabaseAdmin } from "@/lib/auth/supabase";
import { db, type Tx } from "@/lib/db/client";
import {
  academicYear,
  area,
  feeType,
  feeTypeAmount,
  grade,
  institution,
  institutionProgram,
  program,
  staffAccess,
  staffMember,
  transportRate,
  tuitionRate,
  userProfile,
} from "@/lib/db/schema";
import { withActor } from "@/lib/db/with-actor";
import { inScope, refreshDocumentsIn } from "@/lib/documents/refresh";
import { processAsset } from "@/lib/uploads/photo";
import {
  copyFeesInput,
  feeTableInput,
  gradesInput,
  institutionInput,
  programsInput,
  receiptSettingsInput,
  staffAccessInput,
  staffMembersInput,
  transportInput,
  yearsInput,
  type CopyFeesInput,
  type FeeTableInput,
  type GradesInput,
  type InstitutionInput,
  type FeeTypesInput,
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

export type MasterResult = { ok: true } | { ok: false; error: { code: string; message: string } };
const ok: MasterResult = { ok: true };
const fail = (code: string, message: string): MasterResult => ({ ok: false, error: { code, message } });

/** Whether `next` sets any column of `before` to another value. */
const changed = (before: Record<string, unknown>, next: Record<string, unknown>) =>
  Object.entries(next).some(([k, v]) => v !== undefined && before[k] !== v);

/** Brings a link table in line with `next` for one key: deletes what is gone, inserts what is new, leaves the rest. */
async function setLinks(tx: Tx, by: "institutionId" | "programId", key: string, next: string[]) {
  const other = by === "institutionId" ? "programId" : "institutionId";
  const current = (await tx.select().from(institutionProgram).where(eq(institutionProgram[by], key))).map(
    (r) => r[other],
  );
  const drop = current.filter((x) => !next.includes(x));
  const add = next.filter((x) => !current.includes(x));
  if (drop.length)
    await tx
      .delete(institutionProgram)
      .where(and(eq(institutionProgram[by], key), inArray(institutionProgram[other], drop)));
  if (add.length)
    await tx
      .insert(institutionProgram)
      .values(
        add.map((x) => ({ institutionId: by === "institutionId" ? key : x, programId: by === "programId" ? key : x })),
      );
}

export async function saveFeeTable(actorId: string, input: FeeTableInput): Promise<MasterResult> {
  const { institutionId, academicYearId, tuition, amount } = feeTableInput.parse(input);
  const gradeIds = [...new Set([...Object.keys(tuition), ...Object.values(amount).flatMap((g) => Object.keys(g))])];
  return withActor(actorId, "unlock", async (tx) => {
    const run = gradeIds.length
      ? await tx
          .select({ id: grade.id, programId: grade.programId })
          .from(grade)
          .innerJoin(
            institutionProgram,
            and(eq(institutionProgram.programId, grade.programId), eq(institutionProgram.institutionId, institutionId)),
          )
          .where(inArray(grade.id, gradeIds))
      : [];
    if (run.length !== gradeIds.length)
      return fail("grade_not_run", "This institution does not run one of these grades.");
    const programOf = new Map(run.map((g) => [g.id, g.programId]));
    const typeIds = Object.keys(amount);
    const types = typeIds.length
      ? await tx
          .select({ id: feeType.id })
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
      return fail("fee_type_mismatch", "A fee type belongs to another centre or year.");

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
  const { institutionId, academicYearId, timing, add } = input;
  return withActor(actorId, "unlock", async (tx) => {
    const typeIds = Object.keys(timing);
    const types = typeIds.length
      ? await tx
          .select({
            id: feeType.id,
            chargeBasis: feeType.chargeBasis,
            monthMask: feeType.monthMask,
            term: feeType.term,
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
      return fail("fee_type_mismatch", "A fee type belongs to another centre or year.");
    // the grades this institution runs: "All grades" means these, chosen ones must be among them
    const run = add
      ? (
          await tx
            .select({ id: grade.id })
            .from(grade)
            .innerJoin(
              institutionProgram,
              and(
                eq(institutionProgram.programId, grade.programId),
                eq(institutionProgram.institutionId, institutionId),
              ),
            )
            .where(eq(grade.isActive, true))
        ).map((g) => g.id)
      : [];
    if (add && add.grades !== "all" && !add.grades.every((g) => run.includes(g)))
      return fail("grade_not_run", "This institution does not run one of these grades.");

    for (const t of types) {
      const want = timing[t.id]!;
      // a monthly type has months, a one-time type a term (the table's checks); the other one is ignored
      const set =
        t.chargeBasis === "monthly"
          ? { monthMask: want.months ?? t.monthMask }
          : { term: (want.term ?? t.term) as number | null };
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
    if (newArea.name) {
      await tx.insert(area).values({ name: newArea.name }).onConflictDoNothing();
      const [a] = await tx.select({ id: area.id }).from(area).where(eq(area.name, newArea.name));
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
  const { id, programs, ...fields } = institutionInput.parse(input);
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
    if (id) {
      const [before] = await tx.select().from(institution).where(eq(institution.id, id));
      await tx.update(institution).set(next).where(eq(institution.id, id));
      if (before && changed(before, next)) await refreshDocumentsIn(tx, inScope.institution(id));
    } else {
      // a new institution numbers its receipts and credit notes like the first two (plan M10, decision 7)
      const formats = {
        receiptNoFormat: `${fields.shortCode}-T{T}-{YYYY}-{NNNN}`,
        creditNoteFormat: `${fields.shortCode}-CN-{YYYY}-{NNNN}`,
      };
      // shortcut: a refusal here leaves this save's uploaded logo or letterhead unused in storage; rare (a default
      // format clashes only if another institution chose it), so not worth a pre-check before the upload
      const clash = await formatClash(tx, institutionId, formats);
      if (clash) return clash;
      await tx.insert(institution).values({ id: institutionId, ...next, ...formats });
    }
    await setLinks(tx, "institutionId", institutionId, programs);
    return ok;
  });
}

/**
 * Whether an institution's receipt and credit-note formats clash with each other or with any other institution's
 * (plan M10, decision 4): compared with the counter width ignored, so two institutions never print the same number.
 * Every institution row is locked first, in one order, and read again after: two saves at once cannot both pass.
 */
async function formatClash(
  tx: Tx,
  institutionId: string,
  mine: { receiptNoFormat: string; creditNoteFormat: string },
): Promise<MasterResult | null> {
  await tx.select({ id: institution.id }).from(institution).orderBy(asc(institution.id)).for("update");
  if (sameFormat(mine.receiptNoFormat, mine.creditNoteFormat))
    return fail("same_format", "Receipts and credit notes need different formats.");
  const others = await tx.select().from(institution).where(ne(institution.id, institutionId));
  for (const o of others)
    for (const theirs of [o.receiptNoFormat, o.creditNoteFormat])
      for (const f of [mine.receiptNoFormat, mine.creditNoteFormat])
        if (sameFormat(f, theirs))
          return fail("format_taken", `${o.name} already numbers with ${theirs}. Use another format.`);
  return null;
}

/** Screen 10's Receipts box (F7): TRN, bank details and the money number formats. The next number follows them. */
export async function saveReceiptSettings(actorId: string, input: ReceiptSettingsInput): Promise<MasterResult> {
  const { institutionId, ...fields } = receiptSettingsInput.parse(input);
  return withActor(actorId, "unlock", async (tx) => {
    const clash = await formatClash(tx, institutionId, fields);
    if (clash) return clash;
    const saved = await tx
      .update(institution)
      .set(fields)
      .where(eq(institution.id, institutionId))
      .returning({ id: institution.id });
    return saved.length ? ok : fail("not_found", "That institution no longer exists. Reload the page.");
  });
}

/** Program catalogue: rename, choose which institutions run each program, add a program. */
export async function savePrograms(actorId: string, input: ProgramsInput): Promise<MasterResult> {
  const { name, runBy, newProgram } = programsInput.parse(input);
  return withActor(actorId, "unlock", async (tx) => {
    const before = new Map((await tx.select().from(program)).map((p) => [p.id, p]));
    for (const [programId, n] of Object.entries(name)) {
      await tx.update(program).set({ name: n }).where(eq(program.id, programId));
      await setLinks(tx, "programId", programId, runBy[programId] ?? []);
    }
    if (newProgram.name) {
      const [p] = await tx.insert(program).values({ name: newProgram.name }).returning({ id: program.id });
      await setLinks(tx, "programId", p.id, newProgram.runBy);
    }
    const renamed = Object.keys(name).filter((p) => before.has(p) && changed(before.get(p)!, { name: name[p] }));
    if (renamed.length) await refreshDocumentsIn(tx, inScope.programs(renamed));
    return ok;
  });
}

export async function saveGrades(actorId: string, input: GradesInput): Promise<MasterResult> {
  const { programId, name, sequence, newGrade } = gradesInput.parse(input);
  if (newGrade.name && newGrade.sequence === null)
    return fail("sequence_required", "Enter the order for the new grade.");
  return withActor(actorId, "unlock", async (tx) => {
    const before = new Map((await tx.select().from(grade).where(eq(grade.programId, programId))).map((g) => [g.id, g]));
    for (const [gradeId, n] of Object.entries(name))
      await tx
        .update(grade)
        .set({ name: n, sequence: sequence[gradeId] })
        .where(and(eq(grade.id, gradeId), eq(grade.programId, programId)));
    if (newGrade.name) await tx.insert(grade).values({ programId, name: newGrade.name, sequence: newGrade.sequence! });
    const moved = Object.keys(name).filter(
      (g) => before.has(g) && changed(before.get(g)!, { name: name[g], sequence: sequence[g] }),
    );
    if (moved.length) await refreshDocumentsIn(tx, inScope.grades(moved));
    return ok;
  });
}

export async function saveAcademicYears(actorId: string, input: YearsInput): Promise<MasterResult> {
  const { label, startDate, endDate, current, newYear } = yearsInput.parse(input);
  const { label: newLabel, startDate: newStart, endDate: newEnd } = newYear;
  if (newLabel && (!newStart || !newEnd))
    return fail("dates_required", "Enter the start and end dates of the new year.");
  return withActor(actorId, "unlock", async (tx) => {
    const before = new Map((await tx.select().from(academicYear)).map((y) => [y.id, y]));
    for (const [yearId, l] of Object.entries(label))
      await tx
        .update(academicYear)
        .set({ label: l, startDate: startDate[yearId], endDate: endDate[yearId] })
        .where(eq(academicYear.id, yearId));
    if (newLabel) await tx.insert(academicYear).values({ label: newLabel, startDate: newStart!, endDate: newEnd! });
    if (current) {
      // two statements: the partial unique index allows only one current year at any moment
      await tx
        .update(academicYear)
        .set({ isCurrent: false })
        .where(and(eq(academicYear.isCurrent, true), ne(academicYear.id, current)));
      await tx.update(academicYear).set({ isCurrent: true }).where(eq(academicYear.id, current));
    }
    const moved = Object.keys(label).filter(
      (y) =>
        before.has(y) && changed(before.get(y)!, { label: label[y], startDate: startDate[y], endDate: endDate[y] }),
    );
    if (moved.length) await refreshDocumentsIn(tx, inScope.years(moved)); // the year is the letter's title and on the cards
    return ok;
  });
}

/**
 * One role per person for now (the Staff screen is rebuilt for several roles per institution): the role is given at
 * each institution ticked here; a Super Admin is the profile's role and has no grants.
 */
export async function saveStaffAccess(actorId: string, input: StaffAccessInput): Promise<MasterResult> {
  const { userId, role, institutions } = staffAccessInput.parse(input);
  if (userId === actorId && role !== "super_admin") return fail("self_demotion", "You cannot change your own role.");
  const next = role === "super_admin" ? [] : institutions;
  return withActor(actorId, "unlock", async (tx) => {
    await tx
      .update(userProfile)
      .set({ role: role === "super_admin" ? "super_admin" : null })
      .where(eq(userProfile.userId, userId));
    const current = await tx.select().from(staffAccess).where(eq(staffAccess.userId, userId));
    const has = (institutionId: string) => current.some((r) => r.institutionId === institutionId && r.role === role);
    const drop = current.filter((r) => r.role !== role || !next.includes(r.institutionId));
    const add = next.filter((x) => !has(x));
    for (const r of drop)
      await tx
        .delete(staffAccess)
        .where(
          and(
            eq(staffAccess.userId, userId),
            eq(staffAccess.institutionId, r.institutionId),
            eq(staffAccess.role, r.role),
          ),
        );
    if (add.length) await tx.insert(staffAccess).values(add.map((institutionId) => ({ userId, institutionId, role })));
    return ok;
  });
}

/** A centre's class teachers (no login in Phase 1); a row of another centre is left alone. Never deleted, only off. */
export async function saveStaffMembers(actorId: string, input: StaffMembersInput): Promise<MasterResult> {
  const { institutionId, name, active, newMember } = staffMembersInput.parse(input);
  return withActor(actorId, "unlock", async (tx) => {
    for (const [memberId, fullName] of Object.entries(name))
      await tx
        .update(staffMember)
        .set({ fullName, isActive: active.includes(memberId) })
        .where(and(eq(staffMember.id, memberId), eq(staffMember.institutionId, institutionId)));
    if (newMember.name) await tx.insert(staffMember).values({ institutionId, fullName: newMember.name });
    return ok;
  });
}

/** "Copy from another centre": tuition, fee types with amounts and zones for one year, into a centre with none yet. */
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
      return fail("already_has_fees", "This centre already has fees for this year.");

    const programs = (await tx.select().from(institutionProgram).where(eq(institutionProgram.institutionId, to))).map(
      (r) => r.programId,
    );
    const grades = programs.length
      ? new Set(
          (await tx.select({ id: grade.id }).from(grade).where(inArray(grade.programId, programs))).map((g) => g.id),
        )
      : new Set<string>();

    const tuition = await tx
      .select()
      .from(tuitionRate)
      .where(and(eq(tuitionRate.institutionId, from), eq(tuitionRate.academicYearId, year)));
    const copied = tuition
      .filter((r) => grades.has(r.gradeId))
      .map((r) => ({ ...r, id: undefined, institutionId: to }));
    if (copied.length) await tx.insert(tuitionRate).values(copied);

    const types = await tx
      .select()
      .from(feeType)
      .where(and(eq(feeType.institutionId, from), eq(feeType.academicYearId, year)));
    for (const { id: fromId, ...type } of types) {
      const [{ id }] = await tx
        .insert(feeType)
        .values({ ...type, institutionId: to })
        .returning({ id: feeType.id });
      const amounts = (await tx.select().from(feeTypeAmount).where(eq(feeTypeAmount.feeTypeId, fromId))).filter((a) =>
        grades.has(a.gradeId),
      );
      if (amounts.length) await tx.insert(feeTypeAmount).values(amounts.map((a) => ({ ...a, feeTypeId: id })));
    }

    const zones = await tx
      .select()
      .from(transportRate)
      .where(and(eq(transportRate.institutionId, from), eq(transportRate.academicYearId, year)));
    if (zones.length)
      await tx.insert(transportRate).values(zones.map((r) => ({ ...r, id: undefined, institutionId: to })));
    return ok;
  });
}
