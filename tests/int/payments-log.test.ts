import "./setup";
import { csvRows, xlsxRows } from "../xlsx";
import { rolesFor } from "./users";
import type { Role } from "@/lib/authz";
import { eq, sql } from "drizzle-orm";
import { NextRequest } from "next/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { aisha, frozenPlan } from "@/tests/factories";
import type { AuthUser } from "@/lib/authz";
import { visibleInstitutions } from "@/lib/auth/profile";
import { DASHBOARD_ACTIONS, DASHBOARD_SCOPE } from "@/lib/db/applications";
import { db } from "@/lib/db/client";
import { collectionList, feeFigures } from "@/lib/db/collection";
import { paymentsLog } from "@/lib/db/payments";
import { discount, feePlan, feePlanLine, institution } from "@/lib/db/schema";
import { withActor } from "@/lib/db/with-actor";
import { computeFeePlan } from "@/lib/fees";
import { collectInput } from "@/lib/validators/collection";
import { parsePaymentsFilters } from "@/lib/validators/payments";
import { collectPayment } from "@/lib/workflows/collection/collect";
import { exportPayments } from "@/lib/workflows/collection/export";
import { gradeId, JUNIOR, RLC, RZG, YEAR, YEARS } from "./forms";

// M12 task 8: the Payments log and its CSV on fictional pupils; dates are Dec 2027 so no other test's rows fall in range.
const ADMIN_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const COORD_ID = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const TAG = `m12log-${Date.now()}`;
const as = (id: string, role: Role, institutionIds: string[]): AuthUser => ({
  id,
  ...rolesFor(role, institutionIds),
  isActive: true,
  institutionIds,
});
const COLLECTOR = as(ADMIN_ID, "admission_officer", [RLC]);
const OTHER_TAKER = as(COORD_ID, "admission_officer", [RLC]); // an accountant no longer collects
const SUPER = as(ADMIN_ID, "super_admin", []);
const OFFICER = as(ADMIN_ID, "admission_officer", [RLC]);
const COORD = as(COORD_ID, "academic_coordinator", [RLC]);
const D1 = "2027-12-01";
const D2 = "2027-12-02";
const at = (d: string) => new Date(`${d}T10:00:00+04:00`);

const made: string[] = [];
async function pupil(label: string) {
  const plan = computeFeePlan(aisha);
  const g7 = await gradeId("GRADE-7");
  const [fp] = await db()
    .insert(feePlan)
    .values({
      institutionId: RLC,
      academicYearId: YEAR,
      gradeId: g7,
      admissionType: "re_registration",
      ...frozenPlan(),
    })
    .returning();
  await db()
    .insert(feePlanLine)
    .values(
      plan.lines.map((l, i) => ({
        feePlanId: fp!.id,
        kind: l.kind === "tuition" ? ("tuition" as const) : ("adhoc" as const),
        label: l.label,
        chargeBasis: l.basis,
        amount: l.amount,
        standardAmount: l.kind === "tuition" ? l.amount : null,
        sortOrder: i,
        monthMask: l.months,
        term: l.term ?? null,
      })),
    );
  await db()
    .insert(discount)
    .values(
      aisha.discounts!.map((d) => ({
        feePlanId: fp!.id,
        kind: d.kind,
        name: d.name,
        percent: d.percent,
        flatAmount: d.flat,
        createdBy: ADMIN_ID,
      })),
    );
  const [r] = await db().execute<{ id: string }>(sql`
    with s as (insert into student (admission_no, full_name, dob, gender, status)
      values (${`${TAG.toUpperCase()}-${label}`}, ${`${TAG} ${label}`}, '2015-01-01', 'girl', 'active') returning id)
    insert into enrolment (student_id, academic_year_id, institution_id, program_id, grade_id, admission_type,
      admission_date, fee_plan_id, status)
    select s.id, ${YEAR}, ${RLC}, ${JUNIOR}, ${g7}, 're_registration', '2027-04-01', ${fp!.id}, 'approved' from s
    returning id`);
  made.push(r!.id);
  return r!.id;
}
const pay = (who: AuthUser, id: string, amount: number, date: string, over: Record<string, unknown> = {}) =>
  collectPayment(
    who,
    collectInput.parse({ enrolmentId: id, amount, mode: "pos", reference: `R-${amount}`, receivedOn: date, ...over }),
    date,
    at(date),
  );
const logs = () =>
  db().execute<{ what: string; actor_user_id: string; row_count: number }>(
    sql`select what, actor_user_id, row_count from export_log where what = 'payments_csv'`,
  );
const clearLogs = () => db().execute(sql`delete from export_log where what = 'payments_csv'`);
const clearCounter = () =>
  db().execute(sql`delete from number_counter where institution_id = ${RLC} and academic_year_id = ${YEAR}`);
const setTrn = (trn: string | null) =>
  withActor(ADMIN_ID, "test", (tx) => tx.update(institution).set({ trn }).where(eq(institution.id, RLC)));

let trn: string | null;
let a = "";
let b = "";
beforeAll(async () => {
  [{ trn }] = await db().select({ trn: institution.trn }).from(institution).where(eq(institution.id, RLC));
  await setTrn("100000000000003"); // fictional
  await clearCounter();
  await clearLogs();
  a = await pupil("A");
  b = await pupil("B");
  await db().execute(sql`update student set full_name = '=cmd' where admission_no = ${`${TAG.toUpperCase()}-B`}`);
  // A: 1,000 cash on D1 (officer), then 3,917 POS on D2 (other taker, fills Term 1 then Term 2); B: 1,500 Nomod on D2
  expect(await pay(COLLECTOR, a, 1000, D1, { mode: "cash", reference: "" })).toMatchObject({ ok: true });
  expect(await pay(OTHER_TAKER, a, 3917, D2)).toMatchObject({ ok: true });
  expect(await pay(COLLECTOR, b, 1500, D2, { mode: "nomod", reference: "NM-1" })).toMatchObject({ ok: true });
}, 60_000);

afterAll(async () => {
  const mine = sql`(${sql.join(
    made.map((m) => sql`${m}::uuid`),
    sql`, `,
  )})`;
  await db().transaction(async (tx) => {
    await tx.execute(sql`set local session_replication_role = replica`); // money rows are insert-only by trigger
    await tx.execute(sql`delete from term_entry where enrolment_id in ${mine}`);
    await tx.execute(sql`delete from payment where enrolment_id in ${mine}`);
    await tx.execute(sql`create temp table gone on commit drop as
      select student_id, fee_plan_id from enrolment where id in ${mine}`);
    await tx.execute(sql`delete from enrolment where id in ${mine}`);
    await tx.execute(sql`delete from student where id in (select student_id from gone)`);
    await tx.execute(sql`delete from fee_plan_line where fee_plan_id in (select fee_plan_id from gone)`);
    await tx.execute(sql`delete from discount where fee_plan_id in (select fee_plan_id from gone)`);
    await tx.execute(sql`delete from fee_plan where id in (select fee_plan_id from gone)`);
  });
  await clearCounter();
  await clearLogs();
  await setTrn(trn);
});

describe("paymentsLog", () => {
  it("lists newest first with the terms each went to, and totals by mode", async () => {
    const { rows, totals } = await paymentsLog(COLLECTOR, { from: D1, to: D2 });
    expect(rows).toHaveLength(3);
    expect(rows.map((r) => r.amount!).sort((x, y) => x - y)).toEqual([1000, 1500, 3917]);
    expect(rows.at(-1)).toMatchObject({ date: D1, amount: 1000, terms: [1], reference: null });
    expect(rows.find((r) => r.amount === 3917)).toMatchObject({ terms: [1, 2], grade: "GRADE-7" });
    expect(totals).toEqual({
      received: 6417,
      net: 6417,
      refunds: 0,
      byMode: { cash: 1000, pos: 3917, nomod: 1500, account_transfer: 0, cheque: 0, other: 0 },
    });
  });

  it("filters by dates, mode and taker", async () => {
    expect((await paymentsLog(COLLECTOR, { from: D1, to: D1 })).totals.net).toBe(1000);
    expect((await paymentsLog(COLLECTOR, { from: D1, to: D2, mode: "nomod" })).totals.net).toBe(1500);
    const byOther = await paymentsLog(COLLECTOR, { from: D1, to: D2, takenBy: COORD_ID });
    expect(byOther.rows.map((r) => r.amount)).toEqual([3917]);
    expect(byOther.takers.map((t) => t.id)).toEqual(expect.arrayContaining([ADMIN_ID, COORD_ID]));
    expect((await paymentsLog(COLLECTOR, { from: "2027-11-01", to: "2027-11-30" })).rows).toHaveLength(0);
  });

  it("is in the user's institutions only, and refused without payment.log", async () => {
    const elsewhere = as(ADMIN_ID, "accountant", [crypto.randomUUID()]);
    expect((await paymentsLog(elsewhere, { from: D1, to: D2 })).rows).toHaveLength(0);
    // changed with the owner's decision of 7 Dec 2026: the officer opens the log (was refused)
    expect((await paymentsLog(OFFICER, { from: D1, to: D2 })).rows).toHaveLength(3);
    await expect(paymentsLog(COORD, { from: D1, to: D2 })).rejects.toThrow();
  });

  it("takes five queries however many rows", async () => {
    const select = vi.spyOn(db(), "select");
    const distinct = vi.spyOn(db(), "selectDistinct");
    await paymentsLog(COLLECTOR, { from: D1, to: D2 });
    expect(select.mock.calls.length + distinct.mock.calls.length).toBe(5);
    select.mockRestore();
    distinct.mockRestore();
  });
});

describe("feeFigures: the dashboard's Today's collection and Pending now (the owner, 8 Dec 2026)", () => {
  const pendingOn = async (user: AuthUser, institutionId?: string) => {
    const list = await collectionList(user, { yearIds: YEARS, institutionId, payment: "pending" }, D2);
    return { students: list.rows.length, amount: list.rows.reduce((sum, r) => sum + r.pending, 0) };
  };
  const nothing = {
    received: 0,
    refunds: 0,
    net: 0,
    byMode: { cash: 0, pos: 0, nomod: 0, account_transfer: 0, cheque: 0, other: 0 },
    receipts: 0,
  };

  it("reads the day as the payments log does, and what is pending as the fee list's Pending tab", async () => {
    const figures = await feeFigures(COLLECTOR, { yearIds: YEARS }, D2);
    expect(figures?.today).toEqual({
      received: 5417,
      refunds: 0,
      net: 5417,
      byMode: { cash: 0, pos: 3917, nomod: 1500, account_transfer: 0, cheque: 0, other: 0 },
      receipts: 2,
    });
    expect(figures?.pending).toEqual(await pendingOn(COLLECTOR));
    expect(figures!.pending.students).toBeGreaterThanOrEqual(1); // B has paid 1,500 of two terms due
    expect(figures!.pending.amount).toBeGreaterThan(0);
    expect((await feeFigures(COLLECTOR, { yearIds: YEARS }, D1))?.today).toMatchObject({ received: 1000, receipts: 1 });
  });

  it("narrows to one institution, never leaves the user's own, and is null for someone who does not read fees", async () => {
    expect((await feeFigures(SUPER, { yearIds: YEARS, institutionId: RLC }, D2))?.today?.received).toBe(5417);
    const global = await feeFigures(SUPER, { yearIds: YEARS, institutionId: RZG }, D2);
    expect(global?.today).toEqual(nothing);
    expect(global?.pending).toEqual(await pendingOn(SUPER, RZG));
    const elsewhere = as(ADMIN_ID, "admission_officer", [RZG]); // asks for a centre that is not theirs
    expect(await feeFigures(elsewhere, { yearIds: YEARS, institutionId: RLC }, D2)).toEqual({
      today: nothing,
      pending: { students: 0, amount: 0 },
    });
    expect(await feeFigures(COORD, { yearIds: YEARS }, D2)).toBeNull();
  });

  it("an officer of one institution who is the accountant of another chooses between both (Codex, PR 176)", async () => {
    const mixed: AuthUser = {
      id: ADMIN_ID,
      isActive: true,
      superAdmin: false,
      institutionIds: [RZG, RLC],
      grants: [
        { institutionId: RZG, role: "admission_officer" },
        { institutionId: RLC, role: "accountant" },
      ],
    };
    const ids = async (actions: typeof DASHBOARD_SCOPE) =>
      (await visibleInstitutions(mixed, actions)).map((i) => i.id).sort();
    expect(await ids(DASHBOARD_ACTIONS)).toEqual([RZG]); // admissions work: one institution
    expect(await ids(DASHBOARD_SCOPE)).toEqual([RZG, RLC].sort()); // the fee cards count in both, so both are offered
    // each choice is that institution's money only; no choice is the two together
    expect((await feeFigures(mixed, { yearIds: YEARS, institutionId: RLC }, D2))?.today?.received).toBe(5417);
    expect((await feeFigures(mixed, { yearIds: YEARS, institutionId: RZG }, D2))?.today).toEqual(nothing);
    expect((await feeFigures(mixed, { yearIds: YEARS }, D2))?.today?.received).toBe(5417);
  });

  it("the card's link keeps the institution: the log and its export read the same payments (Codex, PR 176)", async () => {
    const here = parsePaymentsFilters({ from: D2, to: D2, institution: RLC }, D2);
    expect(here.institutionId).toBe(RLC);
    expect((await paymentsLog(SUPER, here)).totals.received).toBe(5417);
    const there = parsePaymentsFilters({ from: D2, to: D2, institution: RZG }, D2);
    expect((await paymentsLog(SUPER, there)).rows).toHaveLength(0);
    expect(parsePaymentsFilters({ institution: "" }, D2).institutionId).toBeUndefined(); // no tab chosen
    const lines = (await exportPayments(SUPER, there, "csv")).toString("utf8").trim().split("\n");
    expect(lines).toHaveLength(1); // the header only
    await clearLogs();
  });
});

describe("Payments CSV", () => {
  it("has every column with before-VAT and VAT, escapes a leading =, and logs once with the actor", async () => {
    const csv = (await exportPayments(SUPER, { from: D1, to: D2 })).toString();
    const lines = csv.trim().split("\r\n");
    expect(lines[0]).toBe(
      "Date,Receipt no.,Student,Admission number,Grade · Division,For,Mode,Reference,Amount,Amount before VAT,VAT,Taken by,Note",
    );
    expect(lines).toHaveLength(4);
    expect(lines.find((l) => l.includes(",1500,"))).toContain(
      `'=cmd,${TAG.toUpperCase()}-B,GRADE-7,Term 1,Nomod,NM-1,1500,1428.57,71.43,`,
    );
    expect(lines.find((l) => l.includes(",3917,"))).toContain('"Terms 1, 2",POS,R-3917,3917,3730.48,186.52,');
    const log = await logs();
    expect(log).toHaveLength(1);
    expect(log[0]).toMatchObject({ what: "payments_csv", actor_user_id: ADMIN_ID, row_count: 3 });
  });

  it("the Excel file and the PDF hold the same rows, each logged with its format (ADR-041)", async () => {
    await clearLogs();
    const f = { from: D1, to: D2 };
    const csv = csvRows((await exportPayments(SUPER, f)).toString());
    const xlsx = xlsxRows(await exportPayments(SUPER, f, "xlsx"));
    // the VAT split is a number in Excel, so it adds up: the same figure as the CSV's two decimals
    const figures = (rows: string[][]) => rows.map((r) => r.map((c, i) => (i === 9 || i === 10 ? `${Number(c)}` : c)));
    expect(xlsx.slice(1).map((r) => [r[8], r[9], r[10]])).toContainEqual(["1500", "1428.57", "71.43"]);
    expect(figures(xlsx.slice(1))).toEqual(figures(csv.slice(1)));
    expect(xlsx[0]).toEqual(csv[0]);
    expect((await exportPayments(SUPER, f, "pdf")).subarray(0, 5).toString()).toBe("%PDF-");
    const log = await db().execute<{ format: string; row_count: number }>(
      sql`select filters->>'format' as format, row_count from export_log where what = 'payments_csv' order by 1`,
    );
    expect([...log]).toEqual([
      { format: "csv", row_count: 3 },
      { format: "pdf", row_count: 3 },
      { format: "xlsx", row_count: 3 },
    ]);
    await clearLogs();
  });

  it("the officer exports the payments CSV: its rows, one log row with the actor", async () => {
    await clearLogs();
    const csv = (await exportPayments(OFFICER, { from: D1, to: D2 })).toString();
    expect(csv.trim().split("\r\n")).toHaveLength(4);
    expect(await logs()).toHaveLength(1);
    await clearLogs();
  });

  it("the route refuses the coordinator with 403 and writes no log row", async () => {
    await clearLogs();
    for (const who of [COORD]) {
      vi.resetModules();
      vi.doMock("@/lib/auth", () => ({ getUser: async () => who }));
      const { GET } = await import("@/app/api/fee-collection/payments/export/route");
      const res = await GET(new NextRequest("http://localhost/api/fee-collection/payments/export"));
      expect(res.status).toBe(403);
      vi.doUnmock("@/lib/auth");
    }
    expect(await logs()).toHaveLength(0);
  });

  it("the route takes the blank params an All picker sends", async () => {
    vi.resetModules();
    vi.doMock("@/lib/auth", () => ({ getUser: async () => SUPER }));
    try {
      const { GET } = await import("@/app/api/fee-collection/payments/export/route");
      const res = await GET(new NextRequest("http://localhost/api/fee-collection/payments/export?from=&to=&mode=&by="));
      expect(res.status).toBe(200);
      expect(res.headers.get("content-type")).toContain("text/csv");
      expect(await res.text()).toMatch(/^Date,Receipt no\.,/);
    } finally {
      vi.doUnmock("@/lib/auth");
      await clearLogs();
    }
  });
});
