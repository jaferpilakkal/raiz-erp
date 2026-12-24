import "./setup";
import { csvRows, xlsxRows } from "../xlsx";
import { rolesFor } from "./users";
import type { Role } from "@/lib/authz";
import { eq, sql } from "drizzle-orm";
import { NextRequest } from "next/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { AuthUser } from "@/lib/authz";
import {
  collectionList,
  collectionScope,
  earlierYears,
  studentFees,
  type CollectionFilters,
} from "@/lib/db/collection";
import { db } from "@/lib/db/client";
import { headerOf } from "@/lib/export";
import { exportPending, pendingExport } from "@/lib/workflows/collection/export";
import { division, guardian, student } from "@/lib/db/schema";
import { BUDS, clearExports, gradeId, JUNIOR, OLD_YEARS, RLC, RZG, YEAR, yearOf, YEARS, dropDivisions } from "./forms";
import { owedBefore } from "./money";
import { tenSlots } from "@/tests/factories";

// M11 task 7: the fee collection list. Fictional pupils written straight in SQL (as scale.test does), each with a
// frozen plan of tuition 6,800 (Terms 2,040 · 2,720 · 2,040), then deleted again.
const TAG = `m11col-${Date.now()}`;
const user = (role: Role, institutionIds: string[]): AuthUser => ({
  id: crypto.randomUUID(),
  ...rolesFor(role, institutionIds),
  isActive: true,
  institutionIds,
});
const COLLECTOR = user("admission_officer", [RLC]);
const OFFICER = user("admission_officer", [RLC]);
const COORD = user("academic_coordinator", [RLC]);
const ADMIN = user("super_admin", []);

type Group = {
  label: string;
  n: number;
  inst: string;
  program: string;
  grade: string;
  status: "approved" | "enrolled" | "withdrawn";
  division?: string;
  lines?: boolean;
};

async function seed(tag: string, g: Group) {
  await db().transaction(async (tx) => {
    await tx.execute(sql`create temp table seeded on commit drop as
      select n, gen_random_uuid() stu, gen_random_uuid() plan from generate_series(1, ${g.n}) n`);
    await tx.execute(sql`insert into fee_plan (id, institution_id, academic_year_id, grade_id, admission_type, frozen_at, months_from,
        term_months)
      select plan, ${g.inst}, ${yearOf(g.inst)}, ${g.grade}, 'new', now(), '2027-04-01', '{7,480,3584}' from seeded`);
    if (g.lines !== false)
      await tx.execute(sql`insert into fee_plan_line (fee_plan_id, kind, label, charge_basis, amount, standard_amount, sort_order)
        select plan, 'tuition'::fee_line_kind, 'Tuition fee', 'termly'::line_basis, 6800, 6800, 0 from seeded`);
    await tx.execute(sql`insert into family (id) select stu from seeded`);
    await tx.execute(sql`insert into student (id, family_id, admission_no, full_name, dob, gender, status)
      select stu, stu, upper(${tag}) || '-' || ${g.label} || '-' || n, ${tag} || ' ' || ${g.label} || ' ' || n, '2015-01-01', 'girl', 'active' from seeded`);
    await tx.execute(sql`insert into enrolment (student_id, academic_year_id, institution_id, program_id, grade_id,
        admission_type, admission_date, fee_plan_id, status, division_id, status_reason, status_effective_date)
      select stu, ${yearOf(g.inst)}, ${g.inst}, ${g.program}, ${g.grade}, 'new', '2027-04-01', plan, ${g.status}::enrolment_status,
        ${g.division ?? null}::uuid, case when ${g.status} = 'withdrawn' then 'Fictional' end,
        case when ${g.status} = 'withdrawn' then '2027-06-01'::date end from seeded`);
  });
}

async function cleanup(tag: string) {
  await db().transaction(async (tx) => {
    const mine = sql`select id from student where admission_no like ${`${tag.toUpperCase()}-%`}`;
    await tx.execute(sql`create temp table gone on commit drop as
      select fee_plan_id from enrolment where student_id in (${mine})`);
    await tx.execute(sql`delete from enrolment where student_id in (${mine})`);
    await tx.execute(sql`delete from student where id in (${mine})`);
    await tx.execute(sql`delete from fee_plan_line where fee_plan_id in (select fee_plan_id from gone)`);
    await tx.execute(sql`delete from fee_plan where id in (select fee_plan_id from gone)`);
  });
}

let g7 = "";
let kg1 = "";
let divisionId = "";
const names = (r: { rows: { studentName: string }[] }) => r.rows.map((x) => x.studentName.slice(TAG.length + 1));
/** The list for the test's own pupils only (the stack may hold others). */
const mineOf = async (who: AuthUser, f: Partial<CollectionFilters>, today: string) => {
  const r = await collectionList(who, { yearIds: YEARS, ...f }, today);
  return { ...r, rows: r.rows.filter((x) => x.studentName.startsWith(TAG)) };
};

beforeAll(async () => {
  g7 = await gradeId("GRADE-7");
  kg1 = await gradeId("KG-1");
  [{ id: divisionId }] = await db()
    .insert(division)
    .values({ institutionId: RLC, academicYearId: YEAR, programId: JUNIOR, gradeId: g7, name: TAG, capacity: 25 })
    .returning();
  await seed(TAG, { label: "A", n: 3, inst: RLC, program: JUNIOR, grade: g7, status: "approved" });
  await seed(TAG, {
    label: "B",
    n: 2,
    inst: RLC,
    program: JUNIOR,
    grade: g7,
    status: "enrolled",
    division: divisionId,
  });
  await seed(TAG, {
    label: "C",
    n: 1,
    inst: RLC,
    program: JUNIOR,
    grade: g7,
    status: "withdrawn",
    division: divisionId,
  });
  await seed(TAG, { label: "D", n: 2, inst: RZG, program: BUDS, grade: kg1, status: "approved" });
  await seed(TAG, { label: "E", n: 1, inst: RLC, program: JUNIOR, grade: g7, status: "approved", lines: false });
  const [a1] = await db()
    .select()
    .from(student)
    .where(eq(student.admissionNo, `${TAG.toUpperCase()}-A-1`));
  await db()
    .insert(guardian)
    .values([
      { familyId: a1.familyId, relation: "father", fullName: "Fictional Father", mobile: "+971 50 111 1111" },
      { familyId: a1.familyId, relation: "mother", fullName: "Fictional Mother", mobile: "+971 50 222 2222" },
    ]);
}, 60_000);

afterAll(async () => {
  await cleanup(TAG);
  await dropDivisions([divisionId]);
});

describe("fee collection scope (plan M11 decision 10)", () => {
  it("an accountant of RLC sees RLC's approved, enrolled and withdrawn pupils and none of RZG's", async () => {
    const r = await mineOf(COLLECTOR, {}, "2027-11-15");
    expect(names(r)).toEqual(["A 1", "A 2", "A 3", "B 1", "B 2", "C 1", "E 1"]);
    expect(r.rows.find((x) => x.studentName.endsWith("A 1"))).toMatchObject({
      fatherPhone: "+971 50 111 1111",
      motherPhone: "+971 50 222 2222",
      gradeName: "GRADE-7",
      divisionName: null,
      status: "approved",
    });
    expect(r.rows.find((x) => x.studentName.endsWith("B 1"))).toMatchObject({ divisionName: TAG, status: "enrolled" });
  });

  it("an officer sees the same: approved, enrolled and withdrawn, from approval on (roles plan decision 4)", async () => {
    // changed with the owner's decision of 7 Dec 2026: was only approved pupils with no division
    expect(names(await mineOf(OFFICER, {}, "2027-11-15"))).toEqual(names(await mineOf(COLLECTOR, {}, "2027-11-15")));
    expect(names(await mineOf(OFFICER, {}, "2027-11-15"))).toEqual(["A 1", "A 2", "A 3", "B 1", "B 2", "C 1", "E 1"]);
  });

  it("an accountant sees the same list, and a user with a role per institution sees each grant's institution", async () => {
    const accountant = user("accountant", [RLC]);
    expect(names(await mineOf(accountant, {}, "2027-11-15"))).toEqual(names(await mineOf(OFFICER, {}, "2027-11-15")));
    // officer in RLC, accountant in RZG: fee.read in both; a coordinator in RZG adds nothing
    const mixed: AuthUser = {
      ...user("admission_officer", [RLC]),
      grants: [
        { institutionId: RLC, role: "admission_officer" },
        { institutionId: RZG, role: "accountant" },
        { institutionId: RZG, role: "academic_coordinator" },
      ],
      institutionIds: [RLC, RZG],
    };
    const both = await mineOf(mixed, {}, "2027-11-15");
    expect(names(both)).toEqual(names(await mineOf(ADMIN, {}, "2027-11-15")));
    const rzgCoordinatorOnly: AuthUser = { ...mixed, grants: [{ institutionId: RZG, role: "academic_coordinator" }] };
    expect(collectionScope(rzgCoordinatorOnly)).toBeNull();
  });

  it("the super admin sees both institutions; a coordinator is refused", async () => {
    expect(names(await mineOf(ADMIN, {}, "2027-11-15"))).toEqual([
      "A 1",
      "A 2",
      "A 3",
      "B 1",
      "B 2",
      "C 1",
      "D 1",
      "D 2",
      "E 1",
    ]);
    expect(collectionScope(COORD)).toBeNull();
    await expect(collectionList(COORD, { yearIds: YEARS }, "2027-11-15")).rejects.toThrow();
    expect(collectionScope({ ...COLLECTOR, isActive: false })).toBeNull();
  });
});

describe("terms, due and pending", () => {
  const first = async (today: string) =>
    (await mineOf(COLLECTOR, {}, today)).rows.find((x) => x.studentName.endsWith("A 1"))!;

  it("on 2027-11-15 Terms 1 and 2 are due and Term 3 is not; pending is Terms 1 + 2", async () => {
    const r = await first("2027-11-15");
    expect(r.terms).toEqual([
      { total: 2040, paid: 0, due: true, state: "Unpaid" },
      { total: 2720, paid: 0, due: true, state: "Unpaid" },
      { total: 2040, paid: 0, due: false, state: "Not due" },
    ]);
    expect(r.pending).toBe(4760);
  });

  it("on 2027-08-20 only Term 1 is due", async () => {
    const r = await first("2027-08-20");
    expect(r.terms.map((t) => t.state)).toEqual(["Unpaid", "Not due", "Not due"]);
    expect(r.pending).toBe(2040);
  });

  it("a plan without lines has nothing to collect", async () => {
    const e = (await mineOf(COLLECTOR, {}, "2027-11-15")).rows.find((x) => x.studentName.endsWith("E 1"))!;
    expect(e.terms.map((t) => t.state)).toEqual(["—", "—", "—"]);
    expect(e.pending).toBe(0);
  });
});

describe("filters and tab counts (plan M11 decision 12)", () => {
  it("payment: Pending is whoever owes a due term, Nothing due whoever owes none, Overpaid nobody before M12", async () => {
    const day = "2027-11-15";
    expect((await mineOf(ADMIN, {}, day)).rows.length).toBe(9);
    expect(names(await mineOf(ADMIN, { payment: "pending" }, day))).toEqual([
      "A 1",
      "A 2",
      "A 3",
      "B 1",
      "B 2",
      "C 1",
      "D 1",
      "D 2",
    ]);
    expect(names(await mineOf(ADMIN, { payment: "paid" }, day))).toEqual(["E 1"]);
    expect((await mineOf(ADMIN, { payment: "overpaid" }, day)).rows).toEqual([]);
    // the tabs count what each filter would show, whichever tab is open
    const open = await collectionList(ADMIN, { yearIds: YEARS, payment: "pending" }, day);
    const all = await collectionList(ADMIN, { yearIds: YEARS }, day);
    expect(open.counts).toEqual(all.counts);
    expect(open.all).toEqual(all.rows); // what the find box looks in, whichever tab is open (the owner, 12 Dec 2026)
    expect(open.rows.length).toBe(open.counts.pending);
    expect(all.rows.length).toBe(all.counts.all);
    // before April nothing is due, so nobody is pending
    expect((await mineOf(ADMIN, { payment: "pending" }, "2027-03-01")).rows).toEqual([]);
  });

  it("term judges the payment filter by that term alone", async () => {
    // Term 3 is not due on 2027-11-15: nobody is pending in it; on 2028-01-10 everybody with a Term 3 amount is
    expect((await mineOf(ADMIN, { payment: "pending", term: 3 }, "2027-11-15")).rows).toEqual([]);
    expect((await mineOf(ADMIN, { payment: "pending", term: 3 }, "2028-01-10")).rows.length).toBe(8);
    expect((await mineOf(ADMIN, { payment: "pending", term: 1 }, "2027-11-15")).rows.length).toBe(8);
  });

  it("month: the amount, Pending and Nothing due read what is owed up to that month, whatever today is (ADR-041)", async () => {
    // tuition 6,800 is 680 a month: to April 680, to June all of Term 1, to October 3,400, to March the year
    const day = "2027-11-15";
    const a1 = async (f: Partial<CollectionFilters>, today = day) =>
      (await mineOf(ADMIN, f, today)).rows.find((x) => x.studentName.endsWith("A 1"))!.pending;
    const byMonth = [];
    const picked = ["2027-04", "2027-05", "2027-06", "2027-09", "2027-10", "2027-12", "2028-01", "2028-03"];
    for (const month of picked) byMonth.push(await a1({ month }));
    expect(byMonth).toEqual([680, 1360, 2040, 2720, 3400, 4760, 5440, 6800]);
    const pending = await mineOf(ADMIN, { month: "2027-05", payment: "pending" }, day);
    expect(names(pending)).toEqual(["A 1", "A 2", "A 3", "B 1", "B 2", "C 1", "D 1", "D 2"]);
    expect(pending.rows.every((r) => r.pending === 1360)).toBe(true);
    expect(names(await mineOf(ADMIN, { month: "2027-05", payment: "paid" }, day))).toEqual(["E 1"]);
    // the tabs count by the month too
    const open = await collectionList(ADMIN, { yearIds: YEARS, month: "2027-05", payment: "pending" }, day);
    expect(open.rows.length).toBe(open.counts.pending);
    expect(open.counts.pending + open.counts.paid).toBe(open.counts.all);
    // the month is the picker's, not today's: in March nothing is due by term, yet April is still owed to April
    expect(await a1({ month: "2027-04" }, "2027-03-01")).toBe(680);
    expect((await mineOf(ADMIN, { payment: "pending" }, "2027-03-01")).rows).toEqual([]);
    // a term given with a month is ignored
    expect(await a1({ month: "2028-03", term: 1 })).toBe(6800);
    // the terms themselves stay as they are: due by term
    const row = (await mineOf(ADMIN, { month: "2027-05" }, day)).rows.find((x) => x.studentName.endsWith("A 1"))!;
    expect(row.terms.map((t) => t.state)).toEqual(["Unpaid", "Unpaid", "Not due"]);
  });

  it("institution, grade, division and year narrow the rows", async () => {
    const day = "2027-11-15";
    expect(names(await mineOf(ADMIN, { institutionId: RZG }, day))).toEqual(["D 1", "D 2"]);
    expect(names(await mineOf(ADMIN, { gradeId: kg1 }, day))).toEqual(["D 1", "D 2"]);
    expect(names(await mineOf(ADMIN, { divisionId }, day))).toEqual(["B 1", "B 2", "C 1"]);
    expect((await mineOf(ADMIN, { yearIds: OLD_YEARS }, day)).rows).toEqual([]);
    // a filter outside the user's scope never widens it
    expect((await mineOf(COLLECTOR, { institutionId: RZG }, day)).rows).toEqual([]);
  });
});

describe("what earlier years still owe (DR-10, Y11)", () => {
  const DAY = "2027-04-03";
  const enrolmentOf = async (label: string) =>
    (await mineOf(ADMIN, {}, DAY)).rows.find((r) => r.studentName.endsWith(label))!.id;
  const lines = async (who: AuthUser, f: { yearIds?: string[]; institutionId?: string } = {}) =>
    (await earlierYears(who, { yearIds: YEARS, ...f }, DAY)).map((y) => [y.institutionId, y.yearLabel, y.students, y.amount]); // prettier-ignore

  beforeAll(async () => {
    expect(await lines(ADMIN)).toEqual([]); // the stack holds no other old debt
    await owedBefore(await enrolmentOf("A 1"), RLC, 540); // gone with their students at the end of the file
    await owedBefore(await enrolmentOf("D 1"), RZG, 700);
    await owedBefore(await enrolmentOf("A 2"), RZG, 300); // at Raiz Learning Centre now, the debt is not
  });

  it("is a line for each institution's year, with the figures that year's Pending tab opens on", async () => {
    expect(await lines(ADMIN)).toEqual([
      [RZG, "2025-2026", 2, 1000],
      [RLC, "2025-2026", 1, 540],
    ]);
    const tab = await collectionList(ADMIN, { yearIds: OLD_YEARS, institutionId: RZG, payment: "pending" }, DAY);
    expect(tab.rows.map((r) => r.pending).sort()).toEqual([300, 700]);
  });

  it("is each institution's own: the filter and the person's scope", async () => {
    expect(await lines(ADMIN, { institutionId: RLC })).toEqual([[RLC, "2025-2026", 1, 540]]);
    expect(await lines(COLLECTOR)).toEqual([[RLC, "2025-2026", 1, 540]]);
    expect(await lines(COLLECTOR, { institutionId: RZG })).toEqual([]);
  });

  it("is about the years before the one shown", async () => {
    expect(await lines(ADMIN, { yearIds: OLD_YEARS })).toEqual([]);
    expect(await lines(ADMIN, { yearIds: [YEARS[0]!] })).toEqual([[RLC, "2025-2026", 1, 540]]);
  });
});

describe("1,000 enrolments", () => {
  const BIG = `m11big-${Date.now()}`;
  beforeAll(async () => {
    await seed(BIG, { label: "S", n: 1000, inst: RLC, program: JUNIOR, grade: g7, status: "approved" });
  }, 60_000);
  afterAll(() => cleanup(BIG));

  it("list in under a second", async () => {
    const read = () => collectionList(COLLECTOR, { yearIds: YEARS }, "2027-11-15");
    await read(); // warm the connection and the plans
    const queries = vi.spyOn(db(), "select");
    const start = performance.now();
    const { rows } = await read();
    const ms = Math.round(performance.now() - start);
    expect(queries).toHaveBeenCalledTimes(4); // enrolments, plan lines, discounts, paid per term: never one per student
    queries.mockRestore();
    console.log(`M11 fee collection list at 1,000 enrolments: ${ms} ms`);
    expect(rows.filter((r) => r.studentName.startsWith(BIG)).length).toBe(1000);
    expect(ms).toBeLessThan(1000);
  });
});

describe("Pending CSV (plan M11 decision 11)", () => {
  const logs = (id: string) =>
    db().execute<{ what: string; filters: unknown; row_count: number }>(
      sql`select what, filters, row_count from export_log where actor_user_id = ${id}`,
    );
  // the seeded super admin, since export_log's actor is a real staff account (supabase/seed.sql)
  const SEED_ADMIN = user("super_admin", []);
  SEED_ADMIN.id = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";

  it("has decision 11's columns for the filtered rows only, escapes a leading =, and logs once", async () => {
    const before = (await logs(SEED_ADMIN.id)).length;
    await db().execute(sql`update student set full_name = '=cmd' where admission_no = ${`${TAG.toUpperCase()}-B-1`}`);
    try {
      const filters = { yearIds: YEARS, divisionId };
      const csv = (await exportPending(SEED_ADMIN, filters, "2027-11-15")).toString();
      const lines = csv.trim().split("\r\n");
      expect(lines[0]).toBe(
        "Student,Admission number,Institution,Grade · Division,Father's name,Father's phone,Mother's name,Mother's phone," +
          "Term 1 total,Term 1 paid,Term 1 pending,Term 2 total,Term 2 paid,Term 2 pending," +
          "Term 3 total,Term 3 paid,Term 3 pending,Pending",
      );
      expect(lines).toHaveLength(4); // B 1, B 2, C 1 only
      expect(lines.some((l) => l.startsWith(`'=cmd,${TAG.toUpperCase()}-B-1,`))).toBe(true);
      expect(lines[1]).toMatch(/,GRADE-7 · [^,]+,,,,,2040,0,2040,2720,0,2720,2040,0,0,4760$/);
      const log = await logs(SEED_ADMIN.id);
      expect(log).toHaveLength(before + 1);
      expect(log.at(-1)).toMatchObject({
        what: "fee_pending_csv",
        filters: { ...filters, format: "csv" },
        row_count: 3,
      });
    } finally {
      await clearExports(sql`actor_user_id = ${SEED_ADMIN.id} and what = 'fee_pending_csv'`);
    }
  });

  it("the Excel file holds the CSV's rows with the parents' names, the PDF is the call list, each logged with its format (ADR-041)", async () => {
    const before = (await logs(SEED_ADMIN.id)).length;
    const day = "2027-11-15";
    const f = { yearIds: YEARS, institutionId: RLC, gradeId: g7 };
    try {
      const csv = csvRows((await exportPending(SEED_ADMIN, f, day)).toString());
      expect(xlsxRows(await exportPending(SEED_ADMIN, f, day, "xlsx"))).toEqual(csv);
      const a1 = csv.find((r) => r[1] === `${TAG.toUpperCase()}-A-1`)!;
      expect(a1.slice(4, 8)).toEqual(["Fictional Father", "+971 50 111 1111", "Fictional Mother", "+971 50 222 2222"]);

      // the call list: who to ring, on which number, for how much, and room for a note
      const list = await pendingExport(SEED_ADMIN, f, day, "pdf");
      expect(list.title).toBe("Fee call list");
      expect(list.columns.map(headerOf)).toEqual([
        "Student",
        "Grade, division",
        "Father",
        "Father's mobile",
        "Mother",
        "Mother's mobile",
        "Pending",
        "Notes",
      ]);
      expect(list.rows.find((r) => r[0] === `${TAG} A 1`)).toEqual([
        `${TAG} A 1`,
        "Grade 7",
        "Fictional Father",
        "+971 50 111 1111",
        "Fictional Mother",
        "+971 50 222 2222",
        4760,
        null,
      ]);
      expect(list.rows.find((r) => r[0] === `${TAG} B 2`)![1]).toBe(`Grade 7 ${TAG}`);
      expect(list.rows.map((r) => r[0])).toEqual(csv.slice(1).map((r) => r[0])); // the same pupils, in the same order
      expect(list.filters).toEqual([
        expect.stringMatching(/^AY /),
        "Raiz Learning Centre",
        "Grade 7",
        "As of 15 Nov 2027",
      ]);

      // with a month the amount is what is owed up to it (680 a month: to October 3,400), in every format
      const month = { ...f, payment: "pending" as const, month: "2027-10" };
      const due = await pendingExport(SEED_ADMIN, month, day, "pdf");
      expect(headerOf(due.columns[6]!)).toBe("Due to Oct");
      expect(due.rows.find((r) => r[0] === `${TAG} A 1`)![6]).toBe(3400);
      expect(due.filters.slice(-3)).toEqual(["Pending", "Due to Oct", "As of 15 Nov 2027"]);
      const dueCsv = csvRows((await exportPending(SEED_ADMIN, month, day)).toString());
      expect(dueCsv[0]!.at(-1)).toBe("Due to Oct");
      expect(dueCsv.find((r) => r[1] === `${TAG.toUpperCase()}-A-1`)!.at(-1)).toBe("3400");
      expect((await exportPending(SEED_ADMIN, month, day, "pdf")).subarray(0, 5).toString()).toBe("%PDF-");

      const log = (await logs(SEED_ADMIN.id)).slice(before) as unknown as { filters: Record<string, unknown> }[];
      expect(log.map((l) => [l.filters.format, l.filters.month ?? null]).sort()).toEqual(
        [
          ["csv", null],
          ["xlsx", null],
          ["csv", "2027-10"],
          ["pdf", "2027-10"],
        ].sort(),
      );
    } finally {
      await clearExports(sql`actor_user_id = ${SEED_ADMIN.id} and what = 'fee_pending_csv'`);
    }
  });

  it("the route answers each format with its file type and name, and an unknown format with the CSV", async () => {
    const before = (await logs(SEED_ADMIN.id)).length; // other lists' exports, when their tests ran first
    vi.resetModules();
    vi.doMock("@/lib/auth", () => ({ getUser: async () => SEED_ADMIN }));
    try {
      const { GET } = await import("@/app/api/fee-collection/export/route");
      for (const [format, type, ext] of [
        ["xlsx", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "xlsx"],
        ["pdf", "application/pdf", "pdf"],
        ["exe", "text/csv", "csv"],
      ]) {
        const res = await GET(
          new NextRequest(`http://localhost/api/fee-collection/export?month=2027-10&format=${format}`),
        );
        expect(res.status).toBe(200);
        expect(res.headers.get("content-type")).toContain(type);
        expect(res.headers.get("content-disposition")).toBe(`attachment; filename="fee-pending.${ext}"`);
        expect(res.headers.get("cache-control")).toBe("no-store");
      }
      const log = (await logs(SEED_ADMIN.id)).slice(before) as unknown as { filters: Record<string, unknown> }[];
      expect(log.map((l) => l.filters.format).sort()).toEqual(["csv", "pdf", "xlsx"]);
      expect(log.every((l) => l.filters.month === "2027-10")).toBe(true);
    } finally {
      vi.doUnmock("@/lib/auth");
      await clearExports(sql`actor_user_id = ${SEED_ADMIN.id} and what = 'fee_pending_csv'`);
    }
  });

  it("the route refuses a coordinator with 403 and writes no log row", async () => {
    vi.resetModules();
    vi.doMock("@/lib/auth", () => ({ getUser: async () => COORD }));
    try {
      const { GET } = await import("@/app/api/fee-collection/export/route");
      const res = await GET(new NextRequest("http://localhost/api/fee-collection/export"));
      expect(res.status).toBe(403);
      expect(await logs(COORD.id)).toHaveLength(0);
    } finally {
      vi.doUnmock("@/lib/auth");
    }
  });

  it("the route takes the blank params an All picker sends and returns the CSV", async () => {
    vi.resetModules();
    vi.doMock("@/lib/auth", () => ({ getUser: async () => SEED_ADMIN }));
    try {
      const { GET } = await import("@/app/api/fee-collection/export/route");
      const res = await GET(
        new NextRequest(
          "http://localhost/api/fee-collection/export?year=&institution=&grade=&division=&term=&payment=all",
        ),
      );
      expect(res.status).toBe(200);
      expect(res.headers.get("content-type")).toContain("text/csv");
      expect(await res.text()).toMatch(/^Student,Admission number,/);
    } finally {
      vi.doUnmock("@/lib/auth");
      await clearExports(sql`actor_user_id = ${SEED_ADMIN.id} and what = 'fee_pending_csv'`);
    }
  });
});

describe("studentFees (F2)", () => {
  const idOf = async (label: string) =>
    (
      await db().execute<{ id: string }>(
        sql`select e.id from enrolment e join student s on s.id = e.student_id where s.admission_no = ${`${TAG.toUpperCase()}-${label}`}`,
      )
    )[0]!.id;

  it("gives the terms, the year and each line's months from the engine", async () => {
    const f = (await studentFees(COLLECTOR, await idOf("A-1"), "2027-11-15"))!;
    expect(f.terms.map((t) => [t.total, t.state])).toEqual([
      [2040, "Unpaid"],
      [2720, "Unpaid"],
      [2040, "Not due"],
    ]);
    expect(f.year).toEqual({ total: 6800, paid: 0, dueNow: 4760, toCome: 2040 });
    expect(f.lines).toHaveLength(1);
    expect(f.lines[0]!.figures).toEqual(tenSlots(Array(10).fill(680)));
    expect(f.header).toMatchObject({ fatherName: "Fictional Father", fatherPhone: "+971 50 111 1111" });
  });

  it("is null outside the user's scope", async () => {
    expect(await studentFees(COLLECTOR, await idOf("D-1"), "2027-11-15")).toBeNull(); // another institution
    expect(await studentFees(OFFICER, await idOf("B-1"), "2027-11-15")).not.toBeNull(); // changed: in a division, still the officer's
    expect(await studentFees(COORD, await idOf("A-1"), "2027-11-15")).toBeNull(); // no fee.read
    // the officer reads a withdrawn student's fees too (roles plan decision 2)
    expect(await studentFees(OFFICER, await idOf("C-1"), "2027-11-15")).not.toBeNull();
    expect(await studentFees(OFFICER, await idOf("A-1"), "2027-11-15")).not.toBeNull();
  });
});
