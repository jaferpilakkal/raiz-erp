import "./setup";
import { sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { collectionList, leftBalance, pendingOf, studentFees } from "@/lib/db/collection";
import { db } from "@/lib/db/client";
import { childFees, familyFees } from "@/lib/db/family/fees";
import { familyHome } from "@/lib/db/family/home";
import { carryOverpaid } from "@/lib/workflows/collection/money";
import { SUPER } from "./books";
import { OFFICER, OLD_YEAR, RLC, YEARS } from "./forms";
import { cancelPayment, insertPayment, insertRefund } from "./money";
import { portal, type Child } from "./family-portal";
import { authUserFor } from "./users";

// Stage 4 task 5.1: the parent's Fees are Fee accounts' own figures for the same child and day. One family: Aisha pays
// month by month, Bilal owes for last year too, Omar has left, Zayd at Raiz Global is overpaid. A second family beside.
const TAG = `s4fee-${Date.now()}`;
const p = portal(TAG);
const DAY = "2027-10-25";
const office = authUserFor(SUPER, "super_admin");
const email = (n: string) => `${n}.${TAG}@example.com`.toLowerCase();
const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
let aisha: Child;
let bilal: Child;
let omar: Child;
let zayd: Child;
let theirs: Child;
let lastYear: string;
let family: { familyId: string; name: null };

const fees = async (id: string) => (await studentFees(office, id, DAY))!;

/** Bilal's year before: frozen tuition of 6,800, ended, 6,000 paid. */
async function yearBefore() {
  const [plan] = await db().execute<{ id: string }>(sql`
    insert into fee_plan (institution_id, academic_year_id, grade_id, admission_type, frozen_at, months_from, term_months)
    select institution_id, ${OLD_YEAR}, grade_id, 'new', now(), '2025-04-01', '{7,480,3584}' from enrolment
    where id = ${bilal.enrolmentId} returning id`);
  await db()
    .execute(sql`insert into fee_plan_line (fee_plan_id, kind, label, charge_basis, amount, standard_amount, sort_order)
    values (${plan!.id}, 'tuition', 'Tuition fee', 'termly', 6800, 6800, 0)`);
  const [e] = await db().execute<{ id: string }>(sql`
    insert into enrolment (student_id, academic_year_id, institution_id, program_id, grade_id, admission_type,
      admission_date, fee_plan_id, status, status_effective_date)
    select student_id, ${OLD_YEAR}, institution_id, program_id, grade_id, 'new', '2025-04-01', ${plan!.id}, 'completed',
      '2026-03-31' from enrolment where id = ${bilal.enrolmentId} returning id`);
  await insertPayment({
    enrolmentId: e!.id,
    institutionId: RLC,
    academicYearId: OLD_YEAR,
    amount: 6000,
    receivedOn: "2025-05-01",
    mode: "cash",
    receiptNo: `${TAG}-old`,
    imported: true, // taken before the system: no VAT split, no receipt
    createdBy: OFFICER,
  });
  return e!.id;
}

beforeAll(async () => {
  aisha = await p.admit(email("ours"), { studentName: `Aisha ${TAG}` });
  bilal = await p.admit(email("ours"), { studentName: `Bilal ${TAG}`, dob: "2016-06-06" });
  omar = await p.admit(email("ours"), { studentName: `Omar ${TAG}`, dob: "2015-06-06" });
  zayd = await p.atGlobal(email("ours"), { studentName: `Zayd ${TAG}` });
  theirs = await p.admit(email("theirs"));
  family = { familyId: aisha.familyId, name: null };
  lastYear = await yearBefore();
  // a fee of Term 3 that a withdrawal in September does not take off
  await db().execute(sql`
    insert into fee_plan_line (fee_plan_id, kind, label, charge_basis, amount, term, sort_order)
    select fee_plan_id, 'adhoc', 'Trip', 'one_time', 90, 3, 99 from enrolment where id = ${omar.enrolmentId}`);
  await p.withdraw(omar, "2027-09-30");
  // Aisha: everything up to October and no further
  const [t1, t2] = (await fees(aisha.enrolmentId)).terms;
  await p.pay(aisha, t1!.total, 1);
  const october = (await familyFees(family, DAY)).tables
    .flatMap((t) => t.rows)
    .find((r) => r.enrolmentId === aisha.enrolmentId)!.month;
  expect(october).toBeGreaterThan(0);
  expect(october).toBeLessThan(t2!.total);
  await p.pay(aisha, october, 2);
  // Zayd: 200 above Term 1
  await p.pay(zayd, (await fees(zayd.enrolmentId)).terms[0]!.total + 200, 1);
}, 90_000);

afterAll(async () => {
  await db().transaction(async (tx) => {
    await tx.execute(sql`set local session_replication_role = replica`);
    await tx.execute(sql`delete from term_entry where enrolment_id = ${lastYear}`);
    await tx.execute(sql`delete from payment where enrolment_id = ${lastYear}`);
    await tx.execute(
      sql`create temp table gone on commit drop as select fee_plan_id as id from enrolment where id = ${lastYear}`,
    );
    await tx.execute(sql`delete from enrolment where id = ${lastYear}`);
    await tx.execute(sql`delete from fee_plan_line where fee_plan_id in (select id from gone)`);
    await tx.execute(sql`delete from fee_plan where id in (select id from gone)`);
  });
  await p.cleanup();
});

const rowsOf = async (day = DAY) => (await familyFees(family, day)).tables.flatMap((t) => t.rows);

describe("the parent's Fees", () => {
  it("has a table for each institution, and last year as a row of its own", async () => {
    const { tables } = await familyFees(family, DAY);
    expect(tables.map((t) => t.institutionName)).toEqual(["Raiz Learning Centre", "Raiz Global"]);
    expect(tables[0]!.rows.map((r) => [r.enrolmentId, r.yearLabel])).toEqual([
      [aisha.enrolmentId, "2027-2028"], // two years on the page: every row says which
      [bilal.enrolmentId, "2027-2028"],
      [lastYear, "2025-2026"],
      [omar.enrolmentId, "2027-2028"],
    ]);
    const one = await familyFees({ familyId: theirs.familyId }, DAY);
    expect(one.tables.map((t) => t.rows.map((r) => r.yearLabel))).toEqual([[null]]);
    expect(tables[1]!.rows.map((r) => r.enrolmentId)).toEqual([zayd.enrolmentId]);
  });

  it("says of a year that is over which it is, and that it was last year until a year has gone by", async () => {
    const old = async (day: string) => (await rowsOf(day)).find((r) => r.enrolmentId === lastYear)!;
    expect(await old("2026-10-01")).toMatchObject({ yearLabel: "2025-2026", lastYear: true });
    expect(await old("2027-03-31")).toMatchObject({ lastYear: true });
    expect(await old(DAY)).toMatchObject({ yearLabel: "2025-2026", lastYear: false });
    // the year that runs is no earlier one, on its last day too
    const [now] = (await familyFees(family, "2028-03-31")).tables;
    expect(now).toMatchObject({ over: false, rows: [{ yearLabel: "2027-2028", lastYear: false }, {}, {}, {}] });
  });

  it("gives each child Fee accounts' own figures for the same day", async () => {
    const yearIds = [...YEARS, OLD_YEAR];
    const month = (await collectionList(office, { yearIds, month: DAY.slice(0, 7) }, DAY)).all;
    const rows = await rowsOf();
    expect(rows).toHaveLength(5);
    for (const row of rows) {
      const listed = month.find((r) => r.id === row.enrolmentId)!;
      const f = await fees(row.enrolmentId);
      expect({ total: row.total, paid: row.paid }).toEqual({ total: f.year.total, paid: f.year.paid });
      const ended = row.enrolmentId === omar.enrolmentId || row.enrolmentId === lastYear;
      const left = await leftBalance(row.enrolmentId);
      expect(row.pending).toBe(ended ? left : f.year.dueNow);
      expect(row.pending).toBe(ended ? left : pendingOf(listed.terms));
      expect(row.month).toBe(ended ? left : listed.pending);
    }
    const by = (id: string) => rows.find((r) => r.enrolmentId === id)!;
    expect(by(aisha.enrolmentId).month).toBe(0);
    expect(by(aisha.enrolmentId).pending).toBeGreaterThan(0);
    expect(by(lastYear)).toMatchObject({ total: 6800, paid: 6000, pending: 800, month: 800 });
    expect(by(omar.enrolmentId).pending).toBeGreaterThan(0);
  });

  it("heads them with the sums, which Home asks for too", async () => {
    for (const day of [DAY, "2027-04-10", "2028-03-31"]) {
      const f = await familyFees(family, day);
      const rows = f.tables.flatMap((t) => t.rows);
      expect(f.pending).toBe(sum(rows.map((r) => r.pending)));
      expect(f.toMonth).toBe(sum(rows.map((r) => r.month)));
      expect((await familyHome(family, day)).toPay?.amount ?? 0).toBe(f.toMonth);
    }
  });

  it("opens a child's terms and fee lines, with what is overpaid", async () => {
    for (const child of [aisha, zayd]) {
      const [mine, office] = [(await childFees(family, child.enrolmentId, DAY))!, await fees(child.enrolmentId)];
      expect(mine.terms.map((t) => [t.n, t.months, t.total, t.paid])).toEqual(
        office.terms.map((t) => [t.n, t.months, t.total, t.paid]),
      );
      expect(mine.lines.map((l) => l.label)).toEqual(expect.arrayContaining(["Total tuition fee", "Total fee"]));
      expect(mine.lines.find((l) => l.label === "Total fee")!.value).toBe(office.year.total.toLocaleString("en-US"));
    }
    const statuses = async (c: Child) => (await childFees(family, c.enrolmentId, DAY))!.terms.map((t) => t.status);
    expect(await statuses(aisha)).toEqual(["Paid", "Pending", "Later"]);
    expect((await statuses(zayd))[0]).toBe("Overpaid AED 200");
    // a year that is over owes all of it, also what was for a term that has not come
    const over = (await childFees(family, omar.enrolmentId, DAY))!;
    expect(over.terms[2]).toMatchObject({ total: 90, left: 90, status: "Pending" });
    expect((await fees(omar.enrolmentId)).terms[2]!.due).toBe(false);
  });

  it("lists payments newest first, a cancelled one and a refund, and no receipt for one from before", async () => {
    const [refund] = [
      await insertRefund({
        enrolmentId: zayd.enrolmentId,
        institutionId: zayd.at,
        academicYearId: YEARS[1]!,
        term: 1,
        amount: 200,
        refundedOn: "2026-12-02",
        mode: "cash",
        reason: "Fictional",
        creditNoteNo: `${TAG}-cn`,
        beforeVatFils: 0,
        vatFils: 20000,
        createdBy: OFFICER,
      }),
    ];
    const wrong = await insertPayment({
      enrolmentId: aisha.enrolmentId,
      institutionId: RLC,
      academicYearId: YEARS[0]!,
      amount: 10,
      receivedOn: "2026-12-03",
      mode: "cash",
      receiptNo: `${TAG}-wrong`,
      beforeVatFils: 0,
      vatFils: 1000,
      createdBy: OFFICER,
    });
    await cancelPayment(wrong.id, { cancelledBy: OFFICER, cancelReason: "Fictional", creditNoteNo: `${TAG}-cn2` });
    const { payments } = await familyFees(family, DAY);
    expect(payments.map((x) => x.on)).toEqual([...payments.map((x) => x.on)].sort().reverse());
    expect(payments[0]).toMatchObject({ no: `${TAG}-wrong`, child: "Aisha", method: "Cash", cancelled: true });
    expect(payments[1]).toMatchObject({ id: refund.id, refund: true, amount: -200, child: "Zayd" });
    expect(payments.find((x) => x.no === `${TAG}-old`)).toMatchObject({ child: "Bilal", receiptId: null });
    // nothing of the office comes with it
    expect(Object.keys(payments[0]!).sort()).toEqual(
      "amount at cancelled child creditNoteId id letterId method no on receiptId refund".split(" "),
    );
  });

  it("has a row for a year to come once something is paid into it", async () => {
    const early = "2025-10-01"; // Bilal's year before is running, this one is still to come
    const rows = async () => (await rowsOf(early)).filter((r) => r.name === "Bilal").map((r) => r.enrolmentId);
    expect(await rows()).toEqual([lastYear]);
    await p.pay(bilal, 100, 1);
    expect(await rows()).toEqual([bilal.enrolmentId, lastYear]);
    expect((await rowsOf(early)).find((r) => r.enrolmentId === bilal.enrolmentId)).toMatchObject({
      month: 0,
      pending: 0,
      paid: 100,
    });
  });

  it("asks for no term of a year that is over and settled, though one holds what another lacks", async () => {
    await p.pay({ ...bilal, enrolmentId: lastYear }, 800, 1); // all of it in Term 1
    expect(await leftBalance(lastYear)).toBe(0);
    expect((await childFees(family, lastYear, DAY))!.terms.map((t) => t.status)).toEqual([
      expect.stringMatching(/^Overpaid/),
      "—",
      "—",
    ]);
    expect((await rowsOf()).map((r) => r.enrolmentId)).not.toContain(lastYear);
  });

  it("never moves money paid too much in the old year into the new one: it waits to be refunded", async () => {
    const thisYear = async () => {
      const { month, pending, paid, total } = (await rowsOf()).find((r) => r.enrolmentId === bilal.enrolmentId)!;
      return { month, pending, paid, total };
    };
    const before = await thisYear();
    await p.pay({ ...bilal, enrolmentId: lastYear }, 2_300, 3); // Term 3 is 2,040
    expect(await leftBalance(lastYear)).toBe(-2_300);
    expect(await thisYear()).toEqual(before);
    expect((await rowsOf()).find((r) => r.enrolmentId === lastYear)).toMatchObject({ month: 0, pending: 0 });
    expect((await childFees(family, lastYear, DAY))!.terms[2]!.status).toBe("Overpaid AED 260");
    // the last term has no next one: a year's money is carried within the year
    expect(await carryOverpaid(office, { enrolmentId: lastYear, term: 3 as never, amount: 260 })).toEqual({
      ok: false,
      code: "no_next_term",
    });
  });

  it("opens no other family's year", async () => {
    for (const id of [theirs.enrolmentId, crypto.randomUUID(), "nonsense"])
      expect(await childFees(family, id, DAY)).toBeNull();
    expect((await rowsOf()).map((r) => r.enrolmentId)).not.toContain(theirs.enrolmentId);
  });
});
