import "./setup";
import { DEFAULT_ADMISSION_NO_FORMAT } from "@/lib/applications/admission-no";
import { and, eq, gt, max } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";
import { loadAuthUser, visibleInstitutions } from "@/lib/auth/profile";
import { db } from "@/lib/db/client";
import { loadFeeStructure, loadTransport } from "@/lib/db/fee-structure";
import {
  academicYear,
  area,
  changeLog,
  feeType,
  feeTypeAmount,
  grade,
  institution,
  institutionProgram,
  program,
  transportRate,
  tuitionRate,
} from "@/lib/db/schema";
import { withActor } from "@/lib/db/with-actor";
import { computeFeePlan } from "@/lib/fees";
import {
  saveFeeTypes,
  copyFees,
  saveAcademicYears,
  saveFeeTable,
  saveGrades,
  saveInstitution,
  savePrograms,
  saveStaffAccess,
  saveTransport,
} from "@/lib/workflows/masters";
import { feeTypesInput } from "@/lib/validators/masters";
import { cleanBooks } from "./books";
import { broken } from "./forms";
import { authUserFor } from "./users";

const YEAR = "33333333-3333-4333-8333-333333333333";
const RZG = "11111111-1111-4111-8111-111111111111";
const RLC = "22222222-2222-4222-8222-222222222222";
const JUNIOR = "55555555-5555-4555-8555-555555555555";
const ADMIN = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const OFFICER = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";

const gradeId = async (name: string) => (await db().select().from(grade).where(eq(grade.name, name)))[0].id;
const lastLogId = async () =>
  (
    await db()
      .select({ m: max(changeLog.id) })
      .from(changeLog)
  )[0].m ?? 0;
const logsAfter = (id: number) => db().select().from(changeLog).where(gt(changeLog.id, id));
const cleanups: (() => Promise<unknown>)[] = [];
afterAll(async () => {
  for (const undo of cleanups.reverse()) await undo();
});

// FEE QUOTATIONS sheet, AY 2027–2028: grade, registration, books, uniform, tuition new + terms, tuition re-reg + terms.
type Row = [string, string, number, number, number, number, number[], number, number[]];
const SHEET: Row[] = [
  ["RZG", "PRE-KG", 200, 400, 300, 6000, [1800, 2400, 1800], 6000, [1800, 2400, 1800]],
  ["RZG", "KG-1", 200, 400, 300, 6000, [1800, 2400, 1800], 6000, [1800, 2400, 1800]],
  ["RZG", "KG-2", 200, 400, 300, 6000, [1800, 2400, 1800], 6000, [1800, 2400, 1800]],
  ["RLC", "GRADE-1", 200, 500, 300, 6500, [1950, 2600, 1950], 6000, [1800, 2400, 1800]],
  ["RLC", "GRADE-2", 200, 500, 300, 6500, [1950, 2600, 1950], 6000, [1800, 2400, 1800]],
  ["RLC", "GRADE-3", 200, 500, 350, 6500, [1950, 2600, 1950], 6000, [1800, 2400, 1800]],
  ["RLC", "GRADE-4", 200, 550, 350, 6500, [1950, 2600, 1950], 6000, [1800, 2400, 1800]],
  ["RLC", "GRADE-5", 200, 550, 350, 6500, [1950, 2600, 1950], 6000, [1800, 2400, 1800]],
  ["RLC", "GRADE-6", 200, 550, 350, 6500, [1950, 2600, 1950], 6000, [1800, 2400, 1800]],
  ["RLC", "GRADE-7", 200, 600, 350, 6800, [2040, 2720, 2040], 6300, [1890, 2520, 1890]],
  ["RLC", "GRADE-8", 200, 600, 400, 6800, [2040, 2720, 2040], 6300, [1890, 2520, 1890]],
  ["RLC", "GRADE-9", 200, 650, 400, 6800, [2040, 2720, 2040], 6300, [1890, 2520, 1890]],
];
const ZONES: [string, number][] = [
  ["Baniyas", 330],
  ["Al Wathba", 380],
  ["Shawamekh", 380],
  ["Shamkha", 480],
  ["Al Falah", 480],
  ["Riyad City", 480],
  ["MBZ / Shabiya", 480],
  ["Samha / Shahama", 650],
];

describe("institutions", () => {
  it("Raiz Learning Centre is the main one (wireframe screen 10, requirements §4.1; UAT finding F1)", async () => {
    const rows = await db().select({ id: institution.id, isMain: institution.isMain }).from(institution);
    const main = Object.fromEntries(rows.filter((r) => r.id === RZG || r.id === RLC).map((r) => [r.id, r.isMain]));
    expect(main).toEqual({ [RZG]: false, [RLC]: true });
  });
});

describe("the engine fed from the database reproduces the FEE QUOTATIONS sheet", () => {
  for (const [inst, name, reg, books, uniform, tNew, termsNew, tRereg, termsRereg] of SHEET) {
    it(`${inst} ${name}: new and re-registration`, async () => {
      const structure = await loadFeeStructure(inst === "RZG" ? RZG : RLC, YEAR, await gradeId(name));
      const fresh = computeFeePlan({ structure, admissionType: "new", transport: null });
      expect(fresh.letter.slice(0, 3).map((l) => `${l.label} ${l.value}`)).toEqual([
        `Registration fee ${reg}`,
        `Books & activity fee ${books}`,
        `Uniform fee ${uniform}`,
      ]);
      expect([fresh.tuition.annual, ...fresh.tuition.terms]).toEqual([tNew, ...termsNew]);
      expect(fresh.totals.year).toBe(reg + books + uniform + tNew);
      const rereg = computeFeePlan({ structure, admissionType: "re_registration", transport: null });
      expect([rereg.tuition.annual, ...rereg.tuition.terms]).toEqual([tRereg, ...termsRereg]);
      expect(rereg.totals.year).toBe(books + uniform + tRereg); // registration 0 for re-registration
    });
  }

  it("transport zones, the same at both institutions (owner, 19 Nov 2026): monthly × 10", async () => {
    for (const [name, monthly] of ZONES) {
      const [a] = await db().select().from(area).where(eq(area.name, name));
      const transport = await loadTransport(RLC, YEAR, a.id);
      expect(transport).toEqual({ area: name, monthly });
      expect(await loadTransport(RZG, YEAR, a.id)).toEqual({ area: name, monthly });
      const structure = await loadFeeStructure(RLC, YEAR, await gradeId("GRADE-7"));
      const plan = computeFeePlan({ structure, admissionType: "re_registration", transport });
      expect(plan.lines.find((l) => l.kind === "transport")?.annual).toBe(monthly * 10);
    }
  });

  it("Hannah (GRADE-7 re-reg, no transport, no discount) = 7,250 from the database", async () => {
    const structure = await loadFeeStructure(RLC, YEAR, await gradeId("GRADE-7"));
    expect(computeFeePlan({ structure, admissionType: "re_registration", transport: null }).totals.year).toBe(7250);
  });

  it("a zone the institution does not price loads as no transport", async () => {
    const name = `Raiz Global only ${Date.now()}`;
    await saveTransport(ADMIN, {
      institutionId: RZG,
      academicYearId: YEAR,
      monthly: {},
      newArea: { name, monthly: 300 },
    });
    const [a] = await db().select().from(area).where(eq(area.name, name));
    cleanups.push(async () => {
      await saveTransport(ADMIN, { institutionId: RZG, academicYearId: YEAR, monthly: { [a.id]: null } });
      await withActor(ADMIN, "cleanup", (tx) => tx.delete(area).where(eq(area.id, a.id)));
    });
    expect(await loadTransport(RLC, YEAR, a.id)).toBeNull();
  });
});

describe("master changes behind the switch are audited with the actor", () => {
  it("fee table: an amount and a tuition change log the actor with reason 'unlock'; blank removes the amount", async () => {
    const g1 = await gradeId("GRADE-1");
    const [books] = await db()
      .select()
      .from(feeType)
      .where(and(eq(feeType.institutionId, RLC), eq(feeType.name, "Books & activity")));
    const restore = () =>
      saveFeeTable(ADMIN, {
        institutionId: RLC,
        academicYearId: YEAR,
        tuition: { [g1]: { annualNew: 6500, annualRereg: 6000 } },
        amount: { [books.id]: { [g1]: 500 } },
      });
    cleanups.push(restore);

    const before = await lastLogId();
    expect(
      await saveFeeTable(ADMIN, {
        institutionId: RLC,
        academicYearId: YEAR,
        tuition: { [g1]: { annualNew: 6600, annualRereg: 6000 } },
        amount: { [books.id]: { [g1]: null } },
      }),
    ).toEqual({ ok: true });
    const logs = await logsAfter(before);
    expect(logs.map((l) => [l.tableName, l.action])).toEqual(
      expect.arrayContaining([
        ["tuition_rate", "update"],
        ["fee_type_amount", "delete"],
      ]),
    );
    expect(logs.every((l) => l.actorUserId === ADMIN && l.reason === "unlock")).toBe(true);
    const structure = await loadFeeStructure(RLC, YEAR, g1);
    expect(structure.feeTypes.map((f) => f.label)).toEqual(["Registration fee", "Uniform fee"]); // "—" for books
    expect(structure.tuition).toEqual({ annualNew: 6600, annualRereg: 6000 });
    await restore();
  });

  it("refuses tuition for a grade whose program the institution does not run", async () => {
    const r = await saveFeeTable(ADMIN, {
      institutionId: RZG,
      academicYearId: YEAR,
      tuition: { [await gradeId("GRADE-1")]: { annualNew: 1, annualRereg: 1 } },
      amount: {},
    });
    expect(r).toMatchObject({ ok: false, error: { code: "grade_not_run" } });
  });

  it("a new fee type is a new column; a selected one reaches the engine as `selected`", async () => {
    const name = `Club ${Date.now()}`;
    const columns = (await db().select().from(feeType).where(eq(feeType.institutionId, RLC))).length;
    const g9 = await gradeId("GRADE-9");
    const r = await saveFeeTypes(
      ADMIN,
      feeTypesInput.parse({
        institutionId: RLC,
        academicYearId: YEAR,
        name,
        chargeBasis: "monthly",
        appliesTo: "selected",
        gradeScope: "chosen",
        grades: [g9],
        amount: "50",
      }),
    );
    expect(r.ok).toBe(true);
    const [ft] = await db().select().from(feeType).where(eq(feeType.name, name));
    cleanups.push(() =>
      withActor(ADMIN, "cleanup", async (tx) => {
        await tx.delete(feeTypeAmount).where(eq(feeTypeAmount.feeTypeId, ft.id));
        await tx.delete(feeType).where(eq(feeType.id, ft.id));
      }),
    );
    expect(ft.sortOrder).toBe(columns + 1); // a new column after the existing ones
    // its one amount reached the chosen grade only (owner, 7 Dec 2026, ADR-038)
    expect(await db().select().from(feeTypeAmount).where(eq(feeTypeAmount.feeTypeId, ft.id))).toEqual([
      { feeTypeId: ft.id, gradeId: g9, amount: 50 },
    ]);
    const structure = await loadFeeStructure(RLC, YEAR, g9);
    expect(structure.feeTypes.at(-1)).toEqual({
      key: ft.id,
      label: `${name} fee`,
      basis: "monthly",
      appliesTo: "selected",
      amount: 50,
      months: 1023,
    });
    // selected: absent from a plan until set for the student, so the sheet goldens stay as they are
    expect(computeFeePlan({ structure, admissionType: "new", transport: null }).totals.year).toBe(8050);
  });

  it("a new one-time type for all grades gets its term and one amount each; its term then changes (ADR-038)", async () => {
    const name = `Trip ${Date.now()}`;
    const save = (input: Record<string, unknown>) =>
      saveFeeTypes(ADMIN, feeTypesInput.parse({ institutionId: RLC, academicYearId: YEAR, ...input }));
    expect(await save({ name, chargeBasis: "one_time", term: "2", appliesTo: "all_in_grade", amount: "120" })).toEqual({
      ok: true,
    });
    const [ft] = await db().select().from(feeType).where(eq(feeType.name, name));
    // dropped at the end of this test too: a fee type every grade pays would move the copy test's totals
    const drop = () =>
      withActor(ADMIN, "cleanup", async (tx) => {
        await tx.delete(feeTypeAmount).where(eq(feeTypeAmount.feeTypeId, ft.id));
        await tx.delete(feeType).where(eq(feeType.id, ft.id));
      });
    cleanups.push(drop);
    expect(ft).toMatchObject({ chargeBasis: "one_time", term: 2, monthMask: 1023 });
    const amounts = await db().select().from(feeTypeAmount).where(eq(feeTypeAmount.feeTypeId, ft.id));
    expect(amounts.length).toBeGreaterThan(1); // every grade RLC runs
    expect(amounts.every((a) => a.amount === 120)).toBe(true);
    const g1 = await gradeId("GRADE-1");
    expect((await loadFeeStructure(RLC, YEAR, g1)).feeTypes.find((t) => t.key === ft.id)).toMatchObject({ term: 2 });

    expect(await save({ timing: { [ft.id]: { term: "3" } } })).toEqual({ ok: true });
    expect((await loadFeeStructure(RLC, YEAR, g1)).feeTypes.find((t) => t.key === ft.id)).toMatchObject({ term: 3 });
    // a grade RLC does not run is refused, and nothing is written
    const kg = await gradeId("KG-1");
    expect(
      await save({
        name: `${name} 2`,
        gradeScope: "chosen",
        grades: [kg],
        amount: "5",
        timing: { [ft.id]: { term: "1" } },
      }),
    ).toMatchObject({ ok: false, error: { code: "grade_not_run" } });
    expect((await loadFeeStructure(RLC, YEAR, g1)).feeTypes.find((t) => t.key === ft.id)).toMatchObject({ term: 3 });
    await drop();
  });

  it("transport zones: a new area is created with its rate; blank removes a rate", async () => {
    const name = `Test Area ${Date.now()}`;
    expect(
      await saveTransport(ADMIN, {
        institutionId: RZG,
        academicYearId: YEAR,
        monthly: {},
        newArea: { name, monthly: 300 },
      }),
    ).toEqual({ ok: true });
    const [a] = await db().select().from(area).where(eq(area.name, name));
    cleanups.push(() => withActor(ADMIN, "cleanup", (tx) => tx.delete(area).where(eq(area.id, a.id))));
    expect(await loadTransport(RZG, YEAR, a.id)).toEqual({ area: name, monthly: 300 });
    await saveTransport(ADMIN, { institutionId: RZG, academicYearId: YEAR, monthly: { [a.id]: null } });
    expect(await loadTransport(RZG, YEAR, a.id)).toBeNull();
  });
});

describe("staff access", () => {
  const SUPER = authUserFor(ADMIN, "super_admin");
  it("giving an officer a second institution widens the list queries", async () => {
    const grants = (...ids: string[]) =>
      ids.map((institutionId) => ({ institutionId, role: "admission_officer" as const }));
    cleanups.push(() => saveStaffAccess(SUPER, { userId: OFFICER, superAdmin: false, grants: grants(RZG) }));
    const names = async () =>
      (await visibleInstitutions((await loadAuthUser(OFFICER))!, "application.review")).map((i) => i.name);
    expect(await names()).toEqual(["Raiz Global"]);
    const before = await lastLogId();
    await saveStaffAccess(SUPER, { userId: OFFICER, superAdmin: false, grants: grants(RZG, RLC) });
    expect(await names()).toEqual(["Raiz Global", "Raiz Learning Centre"]);
    const [log] = await logsAfter(before);
    expect(log).toMatchObject({ tableName: "staff_access", action: "insert", actorUserId: ADMIN, reason: "unlock" });
  });

  it("a super admin cannot demote themself", async () => {
    const r = await saveStaffAccess(SUPER, {
      userId: ADMIN,
      superAdmin: false,
      grants: [{ institutionId: RZG, role: "admission_officer" }],
    });
    expect(r).toMatchObject({ ok: false, error: { code: "self_demotion" } });
  });
});

describe("copy from another centre", () => {
  it("copies tuition, fee types with amounts and zones for one year, once", async () => {
    const [inst] = await withActor(ADMIN, "test", (tx) =>
      tx
        .insert(institution)
        .values({
          name: "Test Centre",
          shortCode: `TC${Date.now() % 10000}`,
          receiptNoFormat: "TEST-{YYYY}-{N}",
          creditNoteFormat: "TEST-CN-{YYYY}-{N}",
        })
        .returning(),
    );
    await withActor(ADMIN, "test", (tx) =>
      tx.insert(institutionProgram).values({ institutionId: inst.id, programId: JUNIOR }),
    );
    cleanups.push(() =>
      withActor(ADMIN, "cleanup", async (tx) => {
        const types = await tx.select().from(feeType).where(eq(feeType.institutionId, inst.id));
        for (const t of types) await tx.delete(feeTypeAmount).where(eq(feeTypeAmount.feeTypeId, t.id));
        await tx.delete(feeType).where(eq(feeType.institutionId, inst.id));
        await tx.delete(tuitionRate).where(eq(tuitionRate.institutionId, inst.id));
        await tx.delete(transportRate).where(eq(transportRate.institutionId, inst.id));
        await tx.delete(institutionProgram).where(eq(institutionProgram.institutionId, inst.id));
      }).then(() => cleanBooks([inst.id])),
    );

    const input = { fromInstitutionId: RLC, toInstitutionId: inst.id, academicYearId: YEAR };
    expect(await copyFees(ADMIN, input)).toEqual({ ok: true });
    const structure = await loadFeeStructure(inst.id, YEAR, await gradeId("GRADE-7"));
    expect(computeFeePlan({ structure, admissionType: "re_registration", transport: null }).totals.year).toBe(7250);
    const [baniyas] = await db().select().from(area).where(eq(area.name, "Baniyas"));
    expect(await loadTransport(inst.id, YEAR, baniyas.id)).toEqual({ area: "Baniyas", monthly: 330 });
    expect(await copyFees(ADMIN, input)).toMatchObject({ ok: false, error: { code: "already_has_fees" } });
  });

  it("refuses to copy into a centre that already has fees for the year", async () => {
    const r = await copyFees(ADMIN, { fromInstitutionId: RZG, toInstitutionId: RLC, academicYearId: YEAR });
    expect(r).toMatchObject({ ok: false, error: { code: "already_has_fees" } });
  });
});

describe("institutions, programs, grades and years", () => {
  it("one institution is the main one: the database refuses a second", async () => {
    const main = await db().select({ id: institution.id }).from(institution).where(eq(institution.isMain, true));
    expect(main).toHaveLength(1);
    const other = main[0].id === RLC ? RZG : RLC;
    const second = withActor(ADMIN, "test", (tx) =>
      tx.update(institution).set({ isMain: true }).where(eq(institution.id, other)),
    );
    expect(await broken(second)).toBe("institution_one_main");
  });

  it("each save writes change_log rows with the actor and reason 'unlock'", async () => {
    const stamp = Date.now() % 100000;
    const before = await lastLogId();
    expect(
      await saveInstitution(ADMIN, {
        name: "Test School",
        shortCode: "TSCH",
        admissionNoFormat: DEFAULT_ADMISSION_NO_FORMAT,
        admissionNoStart: 1,
        programs: [],
      }),
    ).toEqual({
      ok: true,
    });
    const [inst] = await db().select().from(institution).where(eq(institution.shortCode, "TSCH"));
    expect(await savePrograms(ADMIN, { newProgram: { name: `Test Program ${stamp}`, runBy: [inst.id] } })).toEqual({
      ok: true,
    });
    const [prog] = await db()
      .select()
      .from(program)
      .where(eq(program.name, `Test Program ${stamp}`));
    expect(await saveGrades(ADMIN, { programId: prog.id, newGrade: { name: "LEVEL-1", sequence: 1 } })).toEqual({
      ok: true,
    });
    expect(
      await saveAcademicYears(ADMIN, {
        newYear: { label: "2099-2100", startDate: "2099-09-01", endDate: "2100-06-30" },
      }),
    ).toEqual({ ok: true });
    const [year] = await db().select().from(academicYear).where(eq(academicYear.label, "2099-2100"));
    expect(await saveAcademicYears(ADMIN, { current: year.id })).toEqual({ ok: true });
    cleanups.push(() =>
      withActor(ADMIN, "cleanup", async (tx) => {
        await tx.update(academicYear).set({ isCurrent: false }).where(eq(academicYear.id, year.id));
        await tx.update(academicYear).set({ isCurrent: true }).where(eq(academicYear.id, YEAR));
        await tx.delete(academicYear).where(eq(academicYear.id, year.id));
        await tx.delete(grade).where(eq(grade.programId, prog.id));
        await tx.delete(institutionProgram).where(eq(institutionProgram.programId, prog.id));
        await tx.delete(program).where(eq(program.id, prog.id));
      }).then(() => cleanBooks([inst.id])),
    );

    const [{ isCurrent: seededStillCurrent }] = await db().select().from(academicYear).where(eq(academicYear.id, YEAR));
    expect(seededStillCurrent).toBe(false); // only one current year
    const logs = await logsAfter(before);
    // a new institution gets its accounts list (m17_books) and HR's short lists (m18_staff) with it
    expect(new Set(logs.map((l) => l.tableName))).toEqual(
      new Set([
        "institution",
        "book_account",
        "hr_list_item",
        "program",
        "institution_program",
        "grade",
        "academic_year",
      ]),
    );
    expect(logs.every((l) => l.actorUserId === ADMIN && l.reason === "unlock")).toBe(true);
  });

  it("unlinking a program that still has fees is refused by the database", async () => {
    await expect(
      saveInstitution(ADMIN, {
        id: RLC,
        name: "Raiz Learning Centre",
        shortCode: "RLC",
        admissionNoFormat: DEFAULT_ADMISSION_NO_FORMAT,
        admissionNoStart: 1,
        programs: [],
      }),
    ).rejects.toMatchObject({
      cause: { code: "23503" },
    });
  });
});
