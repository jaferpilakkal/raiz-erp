import "./setup";
import { and, eq, gt, inArray, max, sql } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";
import { loadAuthUser, visibleInstitutions } from "@/lib/auth/profile";
import { db } from "@/lib/db/client";
import { loadFeeStructure, loadTransport } from "@/lib/db/fee-structure";
import { today } from "@/lib/db/applications";
import { leftBalance } from "@/lib/db/collection";
import { suggestAdmissionNo } from "@/lib/db/review";
import { admissionOptions } from "@/lib/db/admission-options";
import {
  academicYear,
  application,
  area,
  changeLog,
  division,
  enrolment,
  feePlan,
  feePlanLine,
  feeType,
  feeTypeAmount,
  grade,
  institution,
  numberCounter,
  program,
  student,
  transportRate,
  tuitionRate,
} from "@/lib/db/schema";
import { withActor } from "@/lib/db/with-actor";
import { computeFeePlan } from "@/lib/fees";
import { EVERY_MONTH, monthAt } from "@/lib/fees/terms";
import {
  saveFeeTypes,
  copyFees,
  copyYearFees,
  saveAcademicYears,
  saveFeeTable,
  saveAreas,
  saveInstitution,
  savePrograms,
  saveStaffAccess,
  saveTransport,
} from "@/lib/workflows/masters";
import { rejectApplication } from "@/lib/workflows/review";
import { feeTypesInput, institutionInput } from "@/lib/validators/masters";
import { cleanBooks, pupil, testBooks, yearAt } from "./books";
import { areaId, broken, fixtures, gradeId, row, YEAR_RZG, yearOf } from "./forms";
import { authUserFor } from "./users";
import { aprilYear } from "@/tests/factories";

const YEAR = "33333333-3333-4333-8333-333333333333";
const RZG = "11111111-1111-4111-8111-111111111111";
const RLC = "22222222-2222-4222-8222-222222222222";
const JUNIOR = "55555555-5555-4555-8555-555555555555";
const ADMIN = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const OFFICER = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";

const lastLogId = async () =>
  (
    await db()
      .select({ m: max(changeLog.id) })
      .from(changeLog)
  )[0].m ?? 0;
const logsAfter = (id: number) => db().select().from(changeLog).where(gt(changeLog.id, id));
const cleanups: (() => Promise<unknown>)[] = [];
/** The billed months the years form posts: `n` from the first one on, Terms 2 and 3 from the third and the fifth. */
const months = (first: string, n = 10) => {
  const at = (b: number) => monthAt(b, first);
  return { billed: Array.from({ length: n }, (_, b) => at(b)).join(), term2: at(2), term3: at(4) };
};
/** The same for a year the form shows. */
const yearMonths = (id: string, first: string) =>
  Object.fromEntries(Object.entries(months(first)).map(([k, v]) => [k, { [id]: v }]));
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
      const at = inst === "RZG" ? RZG : RLC;
      const structure = await loadFeeStructure(at, yearOf(at), await gradeId(name, at));
      const fresh = computeFeePlan({ year: aprilYear, structure, admissionType: "new", transport: null });
      expect(fresh.letter.slice(0, 3).map((l) => `${l.label} ${l.value}`)).toEqual([
        `Registration fee ${reg}`,
        `Books & activity fee ${books}`,
        `Uniform fee ${uniform}`,
      ]);
      expect([fresh.tuition.annual, ...fresh.tuition.terms]).toEqual([tNew, ...termsNew]);
      expect(fresh.totals.year).toBe(reg + books + uniform + tNew);
      const rereg = computeFeePlan({ year: aprilYear, structure, admissionType: "re_registration", transport: null });
      expect([rereg.tuition.annual, ...rereg.tuition.terms]).toEqual([tRereg, ...termsRereg]);
      expect(rereg.totals.year).toBe(books + uniform + tRereg); // registration 0 for re-registration
    });
  }

  it("transport zones, the same at both institutions (owner, 19 Nov 2026): monthly × 10", async () => {
    for (const [name, monthly] of ZONES) {
      const transport = await loadTransport(RLC, YEAR, await areaId(name));
      expect(transport).toEqual({ area: name, monthly });
      expect(await loadTransport(RZG, YEAR_RZG, await areaId(name, RZG))).toEqual({ area: name, monthly });
      const structure = await loadFeeStructure(RLC, YEAR, await gradeId("GRADE-7"));
      const plan = computeFeePlan({ year: aprilYear, structure, admissionType: "re_registration", transport });
      expect(plan.lines.find((l) => l.kind === "transport")?.annual).toBe(monthly * 10);
    }
  });

  it("Hannah (GRADE-7 re-reg, no transport, no discount) = 7,250 from the database", async () => {
    const structure = await loadFeeStructure(RLC, YEAR, await gradeId("GRADE-7"));
    expect(
      computeFeePlan({ year: aprilYear, structure, admissionType: "re_registration", transport: null }).totals.year,
    ).toBe(7250);
  });

  it("a zone the institution does not price loads as no transport", async () => {
    const name = `Raiz Global only ${Date.now()}`;
    await saveTransport(ADMIN, {
      institutionId: RZG,
      academicYearId: YEAR_RZG,
      monthly: {},
      newArea: { name, monthly: 300 },
    });
    const [a] = await db().select().from(area).where(eq(area.name, name));
    cleanups.push(async () => {
      await saveTransport(ADMIN, { institutionId: RZG, academicYearId: YEAR_RZG, monthly: { [a.id]: null } });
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
      academicYearId: YEAR_RZG,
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
      months: EVERY_MONTH,
    });
    // selected: absent from a plan until set for the student, so the sheet goldens stay as they are
    expect(computeFeePlan({ year: aprilYear, structure, admissionType: "new", transport: null }).totals.year).toBe(
      8050,
    );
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
    expect(ft).toMatchObject({ chargeBasis: "one_time", term: 2, monthMask: EVERY_MONTH });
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
        academicYearId: YEAR_RZG,
        monthly: {},
        newArea: { name, monthly: 300 },
      }),
    ).toEqual({ ok: true });
    const [a] = await db().select().from(area).where(eq(area.name, name));
    cleanups.push(() => withActor(ADMIN, "cleanup", (tx) => tx.delete(area).where(eq(area.id, a.id))));
    expect(await loadTransport(RZG, YEAR_RZG, a.id)).toEqual({ area: name, monthly: 300 });
    await saveTransport(ADMIN, { institutionId: RZG, academicYearId: YEAR_RZG, monthly: { [a.id]: null } });
    expect(await loadTransport(RZG, YEAR_RZG, a.id)).toBeNull();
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
  it("copies into the other's own grades and areas by name, once, and names the grades it has not", async () => {
    const { id } = await testBooks("CPY", null); // Raiz Junior Scholar with Grades 3 and 7, and Baniyas
    cleanups.push(() =>
      withActor(ADMIN, "cleanup", async (tx) => {
        const types = tx.select({ id: feeType.id }).from(feeType).where(eq(feeType.institutionId, id));
        await tx.delete(feeTypeAmount).where(inArray(feeTypeAmount.feeTypeId, types));
        for (const t of [feeType, tuitionRate, transportRate]) await tx.delete(t).where(eq(t.institutionId, id));
      }).then(() => cleanBooks([id])),
    );

    // the copy goes into the new centre's own year of the same name (ADR-048)
    const alone = await yearAt(id, { label: "2031-2032", startDate: "2031-04-01", endDate: "2032-03-31" });
    const copy = (academicYearId: string) =>
      copyFees(ADMIN, { fromInstitutionId: RLC, toInstitutionId: id, academicYearId });
    expect(await copy(alone)).toMatchObject({ ok: false, error: { code: "no_year" } });
    expect(await copy(YEAR)).toMatchObject({ ok: false, error: { code: "not_found" } }); // the other institution's year
    const own = await yearAt(id);
    const [theirs, grades] = [await areaId("Baniyas"), [await gradeId("GRADE-3", id), await gradeId("GRADE-7", id)]];
    const left = [1, 2, 4, 5, 6, 8, 9].map((n) => `Raiz Junior Scholar Grade ${n}`);
    const r = await copy(own);
    expect(r).toMatchObject({ ok: true, message: expect.stringMatching(/^Copied\. Left out, because/) });
    const told = r.ok && r.message!.split(": ")[1]!.slice(0, -1).split(", ");
    expect([...(told || [])].sort()).toEqual(left); // Grades 3 and 7 and every area are its own
    const rates = await db().select().from(tuitionRate).where(eq(tuitionRate.institutionId, id));
    expect(rates.map((x) => x.gradeId).sort()).toEqual(grades.sort());
    const structure = await loadFeeStructure(id, own, await gradeId("GRADE-7", id));
    expect(
      computeFeePlan({ year: aprilYear, structure, admissionType: "re_registration", transport: null }).totals.year,
    ).toBe(7250);
    expect(await loadTransport(id, own, await areaId("Baniyas", id))).toEqual({ area: "Baniyas", monthly: 330 });
    expect(await loadTransport(id, own, await areaId("Al Wathba", id))).toEqual({ area: "Al Wathba", monthly: 380 });
    expect(await loadTransport(id, own, theirs)).toBeNull();
    expect(await db().select().from(area).where(eq(area.institutionId, id))).toHaveLength(ZONES.length);
    expect(await copy(own)).toMatchObject({ ok: false, error: { code: "already_has_fees" } });
  });

  it("refuses to copy into a centre that already has fees for the year", async () => {
    const r = await copyFees(ADMIN, { fromInstitutionId: RZG, toInstitutionId: RLC, academicYearId: YEAR });
    expect(r).toMatchObject({ ok: false, error: { code: "already_has_fees" } });
  });
});

describe("this year's fees copied to next year (Y1, DR-09)", () => {
  const places: string[] = [];
  const place = async (name: string) => {
    const { id } = await testBooks(name, null);
    places.push(id);
    return id;
  };
  afterAll(async () => {
    await withActor(ADMIN, "cleanup", async (tx) => {
      const types = tx.select({ id: feeType.id }).from(feeType).where(inArray(feeType.institutionId, places));
      await tx.delete(feeTypeAmount).where(inArray(feeTypeAmount.feeTypeId, types));
      for (const t of [feeType, tuitionRate, transportRate]) await tx.delete(t).where(inArray(t.institutionId, places));
    });
    await cleanBooks(places);
  });
  /** The April-to-March year that contains today (`ahead` 0), or one after it. */
  const aprilToMarch = (ahead: number) => {
    const day = today();
    const from = Number(day.slice(0, 4)) - (day.slice(5, 7) < "04" ? 1 : 0) + ahead;
    return { label: `${from}-${from + 1}`, startDate: `${from}-04-01`, endDate: `${from + 1}-03-31` };
  };
  const feesOf = async (institutionId: string, academicYearId: string) => {
    const at = (t: typeof tuitionRate | typeof feeType | typeof transportRate) =>
      and(eq(t.institutionId, institutionId), eq(t.academicYearId, academicYearId));
    const types = await db().select().from(feeType).where(at(feeType)).orderBy(feeType.sortOrder);
    const amounts = await db()
      .select()
      .from(feeTypeAmount)
      .where(inArray(feeTypeAmount.feeTypeId, types.map((t) => t.id).concat(YEAR)));
    return {
      tuition: (await db().select().from(tuitionRate).where(at(tuitionRate)))
        .map((t) => [t.gradeId, t.annualNew, t.annualRereg])
        .sort(),
      types: types.map((t) => ({
        name: t.name,
        basis: t.chargeBasis,
        months: t.monthMask,
        term: t.term,
        amounts: amounts
          .filter((a) => a.feeTypeId === t.id)
          .map((a) => [a.gradeId, a.amount])
          .sort(),
      })),
      areas: (await db().select().from(transportRate).where(at(transportRate)))
        .map((r) => [r.areaId, r.monthlyFee])
        .sort(),
    };
  };
  const others = () =>
    Promise.all(
      [tuitionRate, feeType, transportRate].map((t) =>
        db().select().from(t).where(eq(t.institutionId, RLC)).orderBy(t.id),
      ),
    );

  it("copies tuition, fee types with amounts and months, and bus prices, once, and only its own", async () => {
    const id = await place("NXT");
    // the next year runs September to June, so its months are counted from another first month
    const after = aprilToMarch(1);
    const [now, next] = [
      await yearAt(id, aprilToMarch(0)),
      await yearAt(id, {
        ...after,
        startDate: after.startDate.replace("-04-", "-09-"),
        endDate: `${after.label.slice(5)}-06-30`,
      }),
    ];
    const grades = [await gradeId("GRADE-3", id), await gradeId("GRADE-7", id)];
    const zone = await areaId("Baniyas", id);
    const fees = { institutionId: id, academicYearId: now };
    const table = (annualNew: number) => ({
      ...fees,
      tuition: Object.fromEntries(grades.map((g) => [g, { annualNew, annualRereg: annualNew - 500 }])),
    });
    expect(await saveFeeTable(ADMIN, table(6500))).toEqual({ ok: true });
    for (const type of [
      { name: "Books", amount: "500", term: "2" },
      { name: "Meals", amount: "40", chargeBasis: "monthly", months: "3" },
    ])
      expect(await saveFeeTypes(ADMIN, feeTypesInput.parse({ ...fees, ...type }))).toEqual({ ok: true });
    expect(await saveTransport(ADMIN, { ...fees, monthly: { [zone]: 330 } })).toEqual({ ok: true });

    const [mine, theirs] = [await feesOf(id, now), await others()];
    expect(await copyYearFees(ADMIN, { institutionId: id })).toEqual({ ok: true });
    // Meals' April and May (the first two months of this year) are the eighth and ninth of the next
    const moved = (t: (typeof mine.types)[number]) => (t.name === "Meals" ? { ...t, months: (1 << 7) | (1 << 8) } : t);
    expect(await feesOf(id, next)).toEqual({ ...mine, types: mine.types.map(moved) });
    expect(mine.tuition).toHaveLength(2);
    expect(mine.types.map((t) => [t.name, t.months, t.term])).toEqual([
      ["Books", EVERY_MONTH, 2],
      ["Meals", 3, null],
    ]);
    expect(await others()).toEqual(theirs);

    // the copies are their own rows: a change to next year's leaves this year's as it was
    expect(await saveFeeTable(ADMIN, { ...table(7000), academicYearId: next })).toEqual({ ok: true });
    expect(await feesOf(id, now)).toEqual(mine);
    expect(await copyYearFees(ADMIN, { institutionId: id })).toMatchObject({
      ok: false,
      error: { code: "already_has_fees" },
    });
  });

  it("is refused when there is no next year", async () => {
    const id = await place("NXN");
    await yearAt(id, aprilToMarch(0));
    expect(await copyYearFees(ADMIN, { institutionId: id })).toMatchObject({ ok: false, error: { code: "no_year" } });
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

  it("the map location is saved, is emptied by clearing both, and is never half (Q38)", async () => {
    const { id } = await testBooks("MAP", null);
    cleanups.push(() => cleanBooks([id]));
    const [was] = await db().select().from(institution).where(eq(institution.id, id));
    const save = (mapLat: string, mapLng: string) =>
      saveInstitution(ADMIN, {
        id,
        name: was!.name,
        shortCode: "MAPX",
        admissionNoFormat: was!.admissionNoFormat,
        admissionNoStart: 1,
        mapLat,
        mapLng,
      });
    const where = async () => {
      const [now] = await db().select().from(institution).where(eq(institution.id, id));
      return [now!.mapLat, now!.mapLng];
    };
    expect(await save("24.3005", " 54.645 ")).toEqual({ ok: true });
    expect(await where()).toEqual([24.3005, 54.645]);
    for (const [lat, lng] of [["24.3", ""], ["91", "54"], ["24", "181"], ["north", "54"]])
      expect(() => institutionInput.parse({ name: "X", shortCode: "MAPX", admissionNoFormat: "M-{YYYY}-{NNN}", admissionNoStart: 1, mapLat: lat, mapLng: lng })).toThrow(); // prettier-ignore
    expect(await save("", "")).toEqual({ ok: true });
    expect(await where()).toEqual([null, null]);
  });

  it("an admission number format another institution uses is refused with its name; each counts its own (DR-81)", async () => {
    const [rzg] = await db().select().from(institution).where(eq(institution.id, RZG));
    const save = (admissionNoFormat: string, id?: string) =>
      saveInstitution(ADMIN, {
        id,
        name: id ? rzg.name : "Third Example",
        shortCode: id ? rzg.shortCode : "THRD",
        tradeLicenceNo: rzg.tradeLicenceNo,
        address: rzg.address,
        phone: rzg.phone?.replace("+971", ""),
        admissionNoFormat,
        admissionNoStart: rzg.admissionNoStart,
      });
    const taken = {
      ok: false,
      error: {
        code: "format_taken",
        message: "Raiz Learning Centre already numbers with RZ-{YYYY}-{NNN}. Use another format.",
      },
    };
    // the width of the counter makes no second series; a new institution is refused as well
    expect(await save("rz-{YYYY}-{NNNN}", RZG)).toEqual(taken);
    expect(await save("RZ-{YYYY}-{NNN}")).toEqual(taken);
    const [after] = await db().select().from(institution).where(eq(institution.id, RZG));
    expect(after.admissionNoFormat).toBe("RZG-{YYYY}-{NNN}");
    expect(await save(after.admissionNoFormat, RZG)).toEqual({ ok: true }); // its own is no clash
    expect(await suggestAdmissionNo(YEAR_RZG, RZG)).toMatch(/^RZG-2027-\d{3}$/);
    expect(await suggestAdmissionNo(YEAR, RLC)).toMatch(/^RZ-2027-\d{3}$/);
  });

  it("two institutions saving one admission number format at once: exactly one succeeds (the rows are locked first)", async () => {
    const both = await db()
      .select()
      .from(institution)
      .where(inArray(institution.id, [RLC, RZG]));
    const save = (o: (typeof both)[number], admissionNoFormat: string) =>
      saveInstitution(ADMIN, {
        id: o.id,
        name: o.name,
        shortCode: o.shortCode,
        tradeLicenceNo: o.tradeLicenceNo,
        address: o.address,
        phone: o.phone?.replace("+971", ""),
        admissionNoFormat,
        admissionNoStart: o.admissionNoStart,
      });
    const results = await Promise.all(both.map((o) => save(o, "QQ-{YYYY}-{NNN}")));
    expect(results.map((r) => (r.ok ? "ok" : r.error.code)).sort()).toEqual(["format_taken", "ok"]);
    for (const o of both) expect(await save(o, o.admissionNoFormat)).toEqual({ ok: true }); // back as they were
  });

  it("each save writes change_log rows with the actor and reason 'unlock'", async () => {
    const stamp = Date.now() % 100000;
    const before = await lastLogId();
    expect(
      await saveInstitution(ADMIN, {
        name: "Test School",
        shortCode: "TSCH",
        admissionNoFormat: "TSCH-{YYYY}-{NNN}",
        admissionNoStart: 1,
      }),
    ).toEqual({
      ok: true,
    });
    const [inst] = await db().select().from(institution).where(eq(institution.shortCode, "TSCH"));
    const programs = (over: object) => savePrograms(ADMIN, { institutionId: inst.id, ...over });
    expect(await programs({ newProgram: { name: `Test Program ${stamp}` } })).toEqual({ ok: true });
    const [prog] = await db()
      .select()
      .from(program)
      .where(eq(program.name, `Test Program ${stamp}`));
    const added = (name: string, sequence: unknown) => programs({ newGrade: { [prog.id]: { name, sequence } } });
    expect(await added("LEVEL-1", "")).toMatchObject({ ok: false, error: { code: "sequence_required" } });
    expect(await added("LEVEL-1", "1")).toEqual({ ok: true });
    expect(
      await saveAcademicYears(ADMIN, {
        institutionId: inst.id,
        newYear: { label: "2099-2100", startDate: "2099-09-01", endDate: "2100-06-30", ...months("2099-09") },
      }),
    ).toEqual({ ok: true });
    cleanups.push(() => cleanBooks([inst.id]));

    const logs = await logsAfter(before);
    // a new institution gets its accounts list (m17_books) and HR's short lists (m18_staff) with it
    expect(new Set(logs.map((l) => l.tableName))).toEqual(
      new Set(["institution", "book_account", "hr_list_item", "program", "grade", "academic_year"]),
    );
    expect(logs.every((l) => l.actorUserId === ADMIN && l.reason === "unlock")).toBe(true);
  });

  it("the same program, grade and area names at both: renaming one leaves the other, and neither is saved from there", async () => {
    const { id } = await testBooks("OWN", null); // a Raiz Junior Scholar, a Grade 7 and a Baniyas of its own
    cleanups.push(() => cleanBooks([id]));
    const names = async (institutionId: string) => [
      (await db().select().from(program).where(eq(program.institutionId, institutionId))).map((p) => p.name),
      (await db().select().from(grade).where(eq(grade.institutionId, institutionId))).map((g) => g.name).sort(),
      (await db().select().from(area).where(eq(area.institutionId, institutionId))).map((a) => a.name).sort(),
    ];
    const before = await names(RLC);
    const [own] = await db().select().from(program).where(eq(program.institutionId, id));
    expect(own!.name).toBe(before[0]![0]);
    const [g3, g7, home] = [await gradeId("GRADE-3", id), await gradeId("GRADE-7", id), await areaId("Baniyas", id)];
    expect(
      await savePrograms(ADMIN, { institutionId: id, name: { [own!.id]: "Example Juniors" }, grade: { [g7]: "G7" } }),
    ).toEqual({ ok: true });
    expect(await saveAreas(ADMIN, { institutionId: id, name: { [home]: "Example Area" } })).toEqual({ ok: true });
    expect(await names(id)).toEqual([["Example Juniors"], ["G7", "GRADE-3"], ["Example Area"]]);
    expect(await names(RLC)).toEqual(before);

    // a crafted save that names the other institution's
    const refused = { ok: false, error: { code: "not_found" } };
    expect(await savePrograms(ADMIN, { institutionId: RLC, name: { [own!.id]: "X" } })).toMatchObject(refused);
    expect(await savePrograms(ADMIN, { institutionId: RLC, grade: { [g3]: "X" } })).toMatchObject(refused);
    expect(
      await savePrograms(ADMIN, { institutionId: RLC, newGrade: { [own!.id]: { name: "X", sequence: "1" } } }),
    ).toMatchObject(refused);
    const other = { ok: false, error: { code: "area_mismatch" } };
    expect(await saveAreas(ADMIN, { institutionId: RLC, name: { [home]: "X" } })).toMatchObject(other);
    expect(
      await saveTransport(ADMIN, { institutionId: RLC, academicYearId: YEAR, monthly: { [home]: 1 } }),
    ).toMatchObject(other);
    expect(await names(RLC)).toEqual(before);
  });
});

describe("each institution's own years (ADR-048; A2, A8)", () => {
  const f = fixtures("years");
  const places: string[] = [];
  const place = async (name: string) => {
    const { id } = await testBooks(name, null);
    places.push(id);
    return id;
  };
  afterAll(async () => {
    await f.cleanup();
    await cleanBooks(places);
  });
  const yearsAt = (institutionId: string) =>
    db()
      .select({ label: academicYear.label, from: academicYear.startDate, to: academicYear.endDate })
      .from(academicYear)
      .where(eq(academicYear.institutionId, institutionId))
      .orderBy(academicYear.startDate);

  it("each of the eight tables refuses the other institution's year", async () => {
    const at = { institutionId: RLC, academicYearId: YEAR_RZG };
    const g7 = await gradeId("GRADE-7");
    const baniyas = await areaId("Baniyas");
    const plan = { ...at, gradeId: g7, admissionType: "new" as const };
    const form = await row(await f.submit());
    const [omar] = await db().select({ id: student.id }).from(student).where(eq(student.admissionNo, "RZ-2023-044"));
    expect(
      await broken(
        db()
          .insert(tuitionRate)
          .values({ ...at, programId: JUNIOR, gradeId: g7, annualNew: 1, annualRereg: 1 }),
      ),
    ).toBe("tuition_rate_year_fk");
    expect(
      await broken(
        db()
          .insert(transportRate)
          .values({ ...at, areaId: baniyas, monthlyFee: 1 }),
      ),
    ).toBe("transport_rate_year_fk");
    expect(
      await broken(
        db()
          .insert(feeType)
          .values({ ...at, name: "Club", chargeBasis: "monthly", appliesTo: "selected", sortOrder: 99 }),
      ),
    ).toBe("fee_type_year_fk");
    expect(
      await broken(
        db()
          .insert(division)
          .values({ ...at, programId: JUNIOR, gradeId: g7, name: "Z", capacity: 1 }),
      ),
    ).toBe("division_year_fk");
    expect(await broken(db().insert(feePlan).values(plan))).toBe("fee_plan_year_fk");
    expect(
      await broken(
        db()
          .insert(numberCounter)
          .values({ ...at, kind: "receipt", last: 1 }),
      ),
    ).toBe("number_counter_year_fk");
    expect(
      await broken(
        db()
          .insert(application)
          .values({ ...form, id: undefined, reference: `YRS-${Date.now()}`, academicYearId: YEAR_RZG }),
      ),
    ).toBe("application_year_fk");
    // the enrolment's own key: its plan's would refuse it first, so that plan is written with the keys off
    const enrolled = db().transaction(async (tx) => {
      await tx.execute(sql`set local session_replication_role = replica`);
      const [theirs] = await tx.insert(feePlan).values(plan).returning();
      await tx.execute(sql`set local session_replication_role = origin`);
      await tx
        .insert(enrolment)
        .values({ ...at, studentId: omar.id, programId: JUNIOR, gradeId: g7, feePlanId: theirs.id });
    });
    expect(await broken(enrolled)).toBe("enrolment_year_fk");
  });

  it("saving one institution's years leaves the other's as they were; the parent form tick goes with the save", async () => {
    const [a, b] = [await place("YRA"), await place("YRB")];
    const [ya, yb] = [await yearAt(a), await yearAt(b)];
    expect(
      await saveAcademicYears(ADMIN, {
        institutionId: a,
        label: { [ya]: "2027-2028", [yb]: "2040-2041" }, // the other institution's year in the same form is not read
        startDate: { [ya]: "2027-08-01", [yb]: "2040-04-01" },
        endDate: { [ya]: "2028-07-31", [yb]: "2041-03-31" },
        ...yearMonths(ya, "2027-08"),
        open: { [ya]: "on" },
      }),
    ).toEqual({ ok: true });
    expect(await yearsAt(a)).toEqual([{ label: "2027-2028", from: "2027-08-01", to: "2028-07-31" }]);
    expect(await yearsAt(b)).toEqual([{ label: "2027-2028", from: "2027-04-01", to: "2028-03-31" }]);
    const open = async (id: string) =>
      (await db().select({ o: academicYear.openOnForm }).from(academicYear).where(eq(academicYear.id, id)))[0].o;
    expect([await open(ya), await open(yb)]).toEqual([true, false]);
    const unticked = { institutionId: a, label: { [ya]: "2027-2028" }, ...yearMonths(ya, "2027-08") };
    expect(await saveAcademicYears(ADMIN, unticked)).toEqual({ ok: true });
    expect(await open(ya)).toBe(false);
  });

  it("a year of 18 months saves; one over 31 months, one ending before it starts and an overlap are refused by name", async () => {
    const a = await place("YRC");
    const add = (label: string, startDate: string, endDate: string) =>
      saveAcademicYears(ADMIN, { institutionId: a, newYear: { label, startDate, endDate, ...months(startDate, 6) } });
    expect(await add("2027-2028", "2027-04-01", "2028-09-30")).toEqual({ ok: true });
    expect(await add("2029-2032", "2029-04-01", "2031-11-30")).toMatchObject({
      ok: false,
      error: { code: "too_long", message: expect.stringContaining("2029–2032 is 32 months long") },
    });
    expect(await add("2029-2030", "2029-04-01", "2029-04-01")).toMatchObject({ ok: false, error: { code: "dates" } });
    expect(await add("2028-2029", "2028-09-30", "2029-03-31")).toMatchObject({
      ok: false,
      error: { code: "overlap", message: expect.stringContaining("2027–2028 and 2028–2029 overlap") },
    });
    expect(await yearsAt(a)).toHaveLength(1);
    // the database refuses the overlap too, without the workflow
    const direct = withActor(ADMIN, "test", (tx) =>
      tx.insert(academicYear).values({
        institutionId: a,
        label: "2028-2029",
        startDate: "2028-09-30",
        endDate: "2029-03-31",
        termMonths: [1, 2, 4],
      }),
    );
    expect(await broken(direct)).toBe("academic_year_no_overlap");
    // another institution's year may cover the same days
    expect(await yearAt(await place("YRD"))).toBeTruthy();
  });

  it("one child is never in two years at once, whichever institution they are at", async () => {
    const a = await place("YRE");
    const [omar] = await db().select().from(student).where(eq(student.admissionNo, "RZ-2023-044"));
    // a pupil of the other institution takes Omar's place in a year over the same days as his own 2025–2026
    const days = { startDate: "2026-01-01", endDate: "2026-12-31" };
    const same = await yearAt(a, { label: "2025-2026", ...days, termMonths: [1, 2, 4] });
    const there = await pupil(a, undefined, same);
    const move = (tx: Parameters<Parameters<typeof withActor>[2]>[0]) =>
      tx.update(enrolment).set({ studentId: omar.id }).where(eq(enrolment.id, there));
    expect(await broken(withActor(ADMIN, "test", move))).toBe("enrolment_no_overlap");
    // a year that begins once his own has ended is taken; moving it back over those days is then refused
    const later = { startDate: "2026-04-01", endDate: "2026-12-31" };
    class Undo extends Error {}
    const back = withActor(ADMIN, "test", async (tx) => {
      await tx.update(academicYear).set(later).where(eq(academicYear.id, same));
      await move(tx);
      await tx.execute(sql`set constraints all immediate`);
      expect(
        await broken(
          tx.transaction((sp) =>
            sp.update(academicYear).set({ startDate: "2026-03-31" }).where(eq(academicYear.id, same)),
          ),
        ),
      ).toBe("enrolment_no_overlap");
      throw new Undo();
    });
    await expect(back).rejects.toThrow(Undo);
  });

  it("nor when two saves that are each fine alone meet (Codex, PR #288)", async () => {
    type Write = Parameters<typeof withActor>[2];
    // `second` is checked while `first` has passed its own check and is not saved yet: the rule that refuses it
    const meet = async (first: Write, second: Write) => {
      let refused!: Promise<string>;
      await withActor(ADMIN, "test", async (tx) => {
        await first(tx);
        await tx.execute(sql`set constraints all immediate`);
        let checked = false;
        refused = broken(
          withActor(ADMIN, "test", async (other) => {
            await second(other);
            await other.execute(sql`set constraints all immediate`);
          }),
        ).finally(() => (checked = true));
        const waiting = async () =>
          (
            await tx.execute<{ n: number }>(
              sql`select count(*)::int as n from pg_locks where locktype = 'advisory' and not granted`,
            )
          )[0].n > 0;
        while (!checked && !(await waiting())) await new Promise((r) => setTimeout(r, 20));
      });
      return refused;
    };
    const [a, b] = [await place("YRF"), await place("YRG")];
    const until = await yearAt(a, { startDate: "2027-04-01", endDate: "2027-12-31" });
    const from = await yearAt(b, { startDate: "2028-02-01", endDate: "2028-12-31" });
    const studentOf = async (id: string) =>
      (await db().select({ id: enrolment.studentId }).from(enrolment).where(eq(enrolment.id, id)))[0].id;
    const child = await studentOf(await pupil(a, undefined, until));
    const there = await pupil(b, undefined, from);
    const spare = await studentOf(there);
    const ends =
      (endDate: string): Write =>
      (tx) =>
        tx.update(academicYear).set({ endDate }).where(eq(academicYear.id, until));
    // the child is placed in the second year while the first one's last day moves into it
    expect(
      await meet(
        (tx) => tx.update(enrolment).set({ studentId: child }).where(eq(enrolment.id, there)),
        ends("2028-02-10"),
      ),
    ).toBe("enrolment_no_overlap");
    await withActor(ADMIN, "test", (tx) => tx.delete(student).where(eq(student.id, spare)));
    // two institutions move their years towards each other
    expect(
      await meet(
        (tx) => tx.update(academicYear).set({ startDate: "2028-01-10" }).where(eq(academicYear.id, from)),
        ends("2028-01-20"),
      ),
    ).toBe("enrolment_no_overlap");
    expect(await yearsAt(a)).toMatchObject([{ to: "2027-12-31" }]);
  });

  it("the months an approved child has ticked stay as they are; any other one is free to change (ADR-050)", async () => {
    const a = await place("YRH");
    const ya = await yearAt(a);
    const [club] = await withActor(ADMIN, "test", (tx) =>
      tx
        .insert(feeType)
        .values({
          institutionId: a,
          academicYearId: ya,
          name: "Club",
          chargeBasis: "monthly",
          appliesTo: "selected",
          sortOrder: 1,
          monthMask: 0b111 << 5, // September to November
        })
        .returning(),
    );
    const TEN = ["04", "05", "06", "09", "10", "11", "12"].map((m) => `2027-${m}`);
    const all = [...TEN, "2028-01", "2028-02", "2028-03"];
    const save = (billed: string[], term2 = "2027-09", over: Record<string, string> = {}) =>
      saveAcademicYears(ADMIN, {
        institutionId: a,
        label: { [ya]: "2027-2028" },
        billed: { [ya]: billed.join(",") },
        term2: { [ya]: term2 },
        term3: { [ya]: "2028-01" },
        ...Object.fromEntries(Object.entries(over).map(([k, v]) => [k, { [ya]: v }])),
      });
    const now = async () => (await db().select().from(academicYear).where(eq(academicYear.id, ya)))[0];
    const refused = (message: string) => ({ ok: false, error: { code: "months_used", message } });
    try {
      // nobody is approved yet: a month can go and come back
      expect(await save(all.slice(0, -1))).toEqual({ ok: true });
      expect(await save(all)).toEqual({ ok: true });
      await pupil(a, undefined, ya);
      expect(await save(all.slice(0, -1))).toEqual(
        refused("2027–2028: 1 approved child has Mar 2028 ticked, so it stays a billed month of Term 3."),
      );
      await pupil(a, undefined, ya);
      expect(await save(all, "2027-06")).toEqual(
        refused("2027–2028: 2 approved children have Jun 2027 ticked, so it stays a billed month of Term 1."),
      );
      expect((await now()).termMonths).toEqual([7, 480, 3584]);
      // July joins Term 2, and the year may end later
      expect(await save([...all, "2027-07"], "2027-07", { endDate: "2028-04-30" })).toEqual({ ok: true });
      expect(await now()).toMatchObject({ termMonths: [7, 488, 3584], endDate: "2028-04-30" });
      // the first day in March: the same months, each now one place later, and the club's go along
      expect(await save([...all, "2027-07"], "2027-07", { startDate: "2027-03-15" })).toEqual({ ok: true });
      expect(await now()).toMatchObject({ startDate: "2027-03-15", termMonths: [14, 976, 7168] });
      const [after] = await db().select().from(feeType).where(eq(feeType.id, club.id));
      expect(after.monthMask).toBe(0b111 << 6);
      // every term has a month, in order
      for (const [billed, term2] of [
        [all, "2028-02"],
        [all.slice(0, 7), "2027-09"],
      ] as const)
        expect(await save([...billed], term2)).toMatchObject({ ok: false, error: { code: "months" } });
    } finally {
      await withActor(ADMIN, "cleanup", (tx) => tx.delete(feeType).where(eq(feeType.id, club.id)));
    }
  });

  it("a withdrawn child holds the days up to the leaving day, and none when they left before the year began", async () => {
    const days = async (status: string, on: string | null) =>
      (
        await db().execute<{ d: string }>(
          sql`select enrolment_days(${status}::enrolment_status, ${on}::date, '2027-04-01', '2028-03-31')::text as d`,
        )
      )[0].d;
    expect(await days("enrolled", null)).toBe("[2027-04-01,2028-04-01)");
    expect(await days("withdrawn", "2027-06-01")).toBe("[2027-04-01,2027-06-02)");
    expect(await days("withdrawn", "2027-03-01")).toBe("empty");
  });
});

describe("switching off (DR-31; gap 17)", () => {
  const places: string[] = [];
  afterAll(async () => {
    await withActor(ADMIN, "cleanup", async (tx) => {
      const types = tx.select({ id: feeType.id }).from(feeType).where(inArray(feeType.institutionId, places));
      await tx.delete(feeTypeAmount).where(inArray(feeTypeAmount.feeTypeId, types));
      for (const t of [feeType, tuitionRate, transportRate]) await tx.delete(t).where(inArray(t.institutionId, places));
    });
    await cleanBooks(places); // the forms go with their institution
  });
  const open = { openOnForm: true };
  const place = async (name: string) => {
    const { id } = await testBooks(name, null);
    places.push(id);
    const year = await yearAt(id, open);
    const g7 = await gradeId("GRADE-7", id);
    const zone = await areaId("Baniyas", id);
    return { id, year, g7, zone, fees: { institutionId: id, academicYearId: year } };
  };
  const tuition = (annual: number | null) => ({ annualNew: annual, annualRereg: annual });
  const offered = async (institutionId: string) => {
    const o = await admissionOptions();
    const programs = o.programs.filter((p) => p.institutionId === institutionId).map((p) => p.id);
    return {
      institution: o.institutions.some((i) => i.id === institutionId),
      grades: o.grades.filter((g) => programs.includes(g.programId)).map((g) => g.name),
      areas: o.areas.filter((a) => a.institutionId === institutionId).map((a) => a.name),
    };
  };

  it("a grade, program or area switched off leaves the form and stays on its children", async () => {
    const at = await place("OFF");
    const child = await pupil(at.id, undefined, at.year);
    await db().update(enrolment).set({ areaId: at.zone }).where(eq(enrolment.id, child));
    const [mine] = await db().select().from(program).where(eq(program.institutionId, at.id));
    const grades = (on: boolean) => savePrograms(ADMIN, { institutionId: at.id, gradeOn: { [at.g7]: on } });

    expect(await grades(false)).toEqual({ ok: true });
    expect((await offered(at.id)).grades).toEqual(["GRADE-3"]);
    const [kept] = await db().select().from(enrolment).where(eq(enrolment.id, child));
    expect(kept.gradeId).toBe(at.g7);
    // a save that does not show the box leaves it as it is
    expect(await savePrograms(ADMIN, { institutionId: at.id })).toEqual({ ok: true });
    expect((await offered(at.id)).grades).toEqual(["GRADE-3"]);
    expect(await grades(true)).toEqual({ ok: true });
    expect((await offered(at.id)).grades).toEqual(["GRADE-3", "GRADE-7"]);

    expect(await savePrograms(ADMIN, { institutionId: at.id, programOn: { [mine.id]: false } })).toEqual({ ok: true });
    expect((await offered(at.id)).grades).toEqual([]);
    expect(await saveAreas(ADMIN, { institutionId: at.id, on: { [at.zone]: false } })).toEqual({ ok: true });
    expect((await offered(at.id)).areas).toEqual([]);
    const [lives] = await db().select().from(enrolment).where(eq(enrolment.id, child));
    expect(lives.areaId).toBe(at.zone);
    // adding its name again on the fees page does not switch it on: that is the super admin's, on screen 10
    expect(await saveTransport(ADMIN, { ...at.fees, newArea: { name: "Baniyas", monthly: 300 } })).toMatchObject({
      ok: false,
      error: { code: "area_off" },
    });
    expect((await offered(at.id)).areas).toEqual([]);
    expect(await saveAreas(ADMIN, { institutionId: at.id, on: { [at.zone]: true } })).toEqual({ ok: true });
    expect((await offered(at.id)).areas).toEqual(["Baniyas"]);
  });

  it("a fee type switched off leaves every new price and stays on the plans that have it", async () => {
    const at = await place("TYPE");
    expect(await saveFeeTable(ADMIN, { ...at.fees, tuition: { [at.g7]: tuition(6500) } })).toEqual({ ok: true });
    const type = feeTypesInput.parse({ ...at.fees, name: "Books", amount: "500", term: "1" });
    expect(await saveFeeTypes(ADMIN, type)).toEqual({ ok: true });
    const [books] = await db().select().from(feeType).where(eq(feeType.institutionId, at.id));
    const child = await pupil(at.id, undefined, at.year); // 9,000 of tuition
    const [{ feePlanId }] = await db().select().from(enrolment).where(eq(enrolment.id, child));
    const line = { feePlanId, kind: "fee_type" as const, feeTypeId: books.id, label: "Books", chargeBasis: "one_time" as const, amount: 500, standardAmount: 500, sortOrder: 9, term: 1 }; // prettier-ignore
    await db().insert(feePlanLine).values(line);
    try {
      expect((await loadFeeStructure(at.id, at.year, at.g7)).feeTypes).toHaveLength(1);
      expect(await leftBalance(child)).toBe(9500);
      const off = feeTypesInput.parse({ ...at.fees, on: { [books.id]: "" } });
      expect(await saveFeeTypes(ADMIN, off)).toEqual({ ok: true });
      expect((await loadFeeStructure(at.id, at.year, at.g7)).feeTypes).toEqual([]);
      expect(await leftBalance(child)).toBe(9500);
    } finally {
      await db().delete(feePlanLine).where(eq(feePlanLine.feeTypeId, books.id)); // before its fee type goes
    }
  });

  it("a new institution is off, and is switched on only once it has a program and fees in a year open to the form", async () => {
    const code = `NW${Date.now() % 1000}`.replace(/\d/g, (d) => "ABCDEFGHIJ"[Number(d)]!);
    const input = { name: `Example ${code}`, shortCode: code, admissionNoFormat: `${code}-{YYYY}-{NNN}` };
    expect(await saveInstitution(ADMIN, { ...input, admissionNoStart: 1 })).toEqual({ ok: true });
    const [made] = await db().select().from(institution).where(eq(institution.shortCode, code));
    places.push(made.id);
    expect(made.isActive).toBe(false);
    const switchOn = () => saveInstitution(ADMIN, { ...input, id: made.id, admissionNoStart: 1, inUse: true });
    const refused = { ok: false, error: { code: "not_ready" } };
    expect(await switchOn()).toMatchObject(refused);

    expect(await savePrograms(ADMIN, { institutionId: made.id, newProgram: { name: "Example Program" } })).toEqual({
      ok: true,
    });
    const [own] = await db().select().from(program).where(eq(program.institutionId, made.id));
    expect(
      await savePrograms(ADMIN, { institutionId: made.id, newGrade: { [own.id]: { name: "GRADE-1", sequence: 1 } } }),
    ).toEqual({ ok: true });
    const year = await yearAt(made.id); // not open on the form
    const g1 = await gradeId("GRADE-1", made.id);
    expect(
      await saveFeeTable(ADMIN, { institutionId: made.id, academicYearId: year, tuition: { [g1]: tuition(5000) } }),
    ).toEqual({ ok: true });
    expect(await switchOn()).toMatchObject(refused);
    expect((await offered(made.id)).institution).toBe(false);

    await withActor(ADMIN, "test", (tx) =>
      tx.update(academicYear).set({ openOnForm: true }).where(eq(academicYear.id, year)),
    );
    expect(await switchOn()).toEqual({ ok: true });
    expect((await offered(made.id)).institution).toBe(true);
  });

  it("a tuition rate, a transport rate or a fee type's amount that prices a waiting form is not removed", async () => {
    const at = await place("WAIT");
    expect(await saveFeeTable(ADMIN, { ...at.fees, tuition: { [at.g7]: tuition(6500) } })).toEqual({ ok: true });
    expect(await saveTransport(ADMIN, { ...at.fees, monthly: { [at.zone]: 330 } })).toEqual({ ok: true });
    const type = feeTypesInput.parse({ ...at.fees, name: "Books", amount: "500", term: "1" });
    expect(await saveFeeTypes(ADMIN, type)).toEqual({ ok: true });
    const [books] = await db().select().from(feeType).where(eq(feeType.institutionId, at.id));
    const form = await fixtures("Masters waiting").submit({
      institutionId: at.id,
      gradeId: at.g7,
      areaId: at.zone,
      transportOptIn: "yes",
      pickupPoint: "Example gate",
    });
    const { studentName, reference } = await row(form);

    const removals = [
      () => saveFeeTable(ADMIN, { ...at.fees, tuition: { [at.g7]: tuition(null) } }),
      () => saveTransport(ADMIN, { ...at.fees, monthly: { [at.zone]: null } }),
      () => saveFeeTable(ADMIN, { ...at.fees, amount: { [books.id]: { [at.g7]: null } } }),
      () => saveFeeTypes(ADMIN, feeTypesInput.parse({ ...at.fees, on: { [books.id]: "" } })),
    ];
    for (const remove of removals)
      expect(await remove()).toMatchObject({
        ok: false,
        error: { code: "forms_waiting", message: expect.stringContaining(`${studentName} (${reference})`) },
      });
    expect((await loadFeeStructure(at.id, at.year, at.g7)).feeTypes).toHaveLength(1);
    expect(await loadTransport(at.id, at.year, at.zone)).toMatchObject({ monthly: 330 });

    // a changed amount and a box that was empty already are not removals
    expect(
      await saveFeeTable(ADMIN, {
        ...at.fees,
        tuition: { [at.g7]: tuition(6600), [await gradeId("GRADE-3", at.id)]: tuition(null) },
      }),
    ).toEqual({ ok: true });

    expect(await rejectApplication(OFFICER, form, { reason: "Example" })).toEqual({ ok: true });
    for (const remove of removals) expect(await remove()).toEqual({ ok: true });
  });
});
