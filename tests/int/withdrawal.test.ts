import "./setup";
import { rolesFor } from "./users";
import { and, asc, eq, inArray, ne, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { aisha, frozenPlan, ten } from "@/tests/factories";
import type { AuthUser } from "@/lib/authz";
import type { LetterSnapshot } from "@/lib/documents/letter";
import { db } from "@/lib/db/client";
import { studentFees } from "@/lib/db/collection";
import { refundRequests } from "@/lib/db/refund-requests";
import {
  bus,
  busInstitution,
  busPlace,
  busRoute,
  division,
  familyRequest,
  document,
  enrolment,
  feeChangeNote,
  feePlan,
  feePlanLine,
  institution,
  refund,
  student,
  transportNote,
} from "@/lib/db/schema";
import { studentRecord } from "@/lib/db/students";
import { placesOf } from "@/lib/db/transport/places";
import { withActor } from "@/lib/db/with-actor";
import { computeFeePlan } from "@/lib/fees";
import { collectInput, refundInput, refundRequestInput } from "@/lib/validators/collection";
import { collectPayment } from "@/lib/workflows/collection/collect";
import { refundOverpaid, requestRefund } from "@/lib/workflows/collection/money";
import { changeStatus } from "@/lib/workflows/students";
import { areaId, BUDS, gradeId, JUNIOR, RLC, RZG, YEAR, YEAR_RZG, dropDivisions } from "./forms";
import { assertMoneyHeld, clearNumbers } from "./money";
import { addBus, addRoute, notesOf, placeRows } from "./riders";

// The refresh runs last in a withdrawal's transaction, so a test can fail it to prove the unticks roll back with it.
vi.mock("@/lib/documents/refresh", async (orig) => {
  const m = await orig<typeof import("@/lib/documents/refresh")>();
  return { ...m, refreshDocuments: vi.fn(m.refreshDocuments) };
});
const { refreshDocuments } = await import("@/lib/documents/refresh");
// Transportation's half of the unticking, left out once to show Change status itself writes no transport line.
vi.mock("@/lib/workflows/collection/transport", async (orig) => {
  const m = await orig<typeof import("@/lib/workflows/collection/transport")>();
  return { ...m, moveForLeaving: vi.fn(m.moveForLeaving) };
});
const { moveForLeaving } = await import("@/lib/workflows/collection/transport");

// M13 task 7, decision 10: a withdrawal unticks the months after the effective month in its own transaction.
const { askChange } = await import("@/lib/workflows/family/requests");
const { familyOf } = await import("./family");

const ADMIN_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const TAG = `m13wd-${Date.now()}`;
const TODAY = "2027-11-15";
const NOW = new Date("2027-11-15T10:00:00+04:00");
const COLLECTOR: AuthUser = {
  id: ADMIN_ID,
  ...rolesFor("admission_officer", [RLC]),
  isActive: true,
  institutionIds: [RLC],
};
const DEC_TO_MAR = ten(0b1111000000);
const JAN_TO_MAR = ten(0b1110000000);
const MAR = ten(0b1000000000);

let div = "";
const made: string[] = [];
let trn: string | null = null;
const buses: string[] = [];

/** Aisha (GRADE-7, Baniyas transport) with a frozen plan, enrolled in the division. */
async function pupil(label: string) {
  const grade = await gradeId("GRADE-7");
  const plan = computeFeePlan(aisha);
  const [fp] = await db()
    .insert(feePlan)
    .values({ institutionId: RLC, academicYearId: YEAR, gradeId: grade, admissionType: "new", ...frozenPlan() })
    .returning();
  const home = await areaId("Baniyas");
  await db()
    .insert(feePlanLine)
    .values(
      plan.lines.map((l, i) => ({
        feePlanId: fp!.id,
        kind: l.kind === "tuition" || l.kind === "transport" ? l.kind : ("adhoc" as const),
        areaId: l.kind === "transport" ? home : null,
        label: l.label,
        chargeBasis: l.basis,
        amount: l.amount,
        standardAmount: l.kind === "tuition" || l.kind === "transport" ? l.amount : null,
        sortOrder: i,
        monthMask: l.months,
        term: l.term ?? null,
      })),
    );
  const [r] = await db().execute<{ id: string }>(sql`
    with f as (insert into family default values returning id),
    s as (insert into student (family_id, admission_no, full_name, dob, gender, status)
      values ((select id from f), ${`${TAG.toUpperCase()}-${label}`}, ${`${TAG} ${label}`}, '2015-01-01', 'girl', 'active') returning id)
    insert into enrolment (student_id, academic_year_id, institution_id, program_id, grade_id, admission_type,
      admission_date, fee_plan_id, status, division_id)
    select s.id, ${YEAR}, ${RLC}, ${JUNIOR}, ${grade}, 'new'::admission_type, '2027-04-01', ${fp!.id},
      'enrolled'::enrolment_status, ${div}::uuid from s returning id`);
  made.push(r!.id);
  return r!.id;
}

const enrol = async (id: string) => (await db().select().from(enrolment).where(eq(enrolment.id, id)))[0]!;
const rowsOf = async (id: string) =>
  db()
    .select()
    .from(feePlanLine)
    .where(eq(feePlanLine.feePlanId, (await enrol(id)).feePlanId))
    .orderBy(feePlanLine.id);
const masks = async (id: string) => (await rowsOf(id)).map((l) => [l.id, l.monthMask]);
const planVersion = async (id: string) =>
  (
    await db()
      .select()
      .from(feePlan)
      .where(eq(feePlan.id, (await enrol(id)).feePlanId))
  )[0]!.version;
const notes = (id: string) =>
  db()
    .select()
    .from(feeChangeNote)
    .where(eq(feeChangeNote.enrolmentId, id))
    .orderBy(asc(feeChangeNote.createdAt), asc(feeChangeNote.id));
const pay = (enrolmentId: string, amount: number, receivedOn: string) =>
  collectPayment(
    COLLECTOR,
    collectInput.parse({ enrolmentId, amount, mode: "pos", reference: "POS-1", receivedOn }),
    TODAY,
    NOW,
  );
const withdraw = async (id: string, effectiveDate: string, reason = "Family moved abroad") =>
  changeStatus(ADMIN_ID, {
    id,
    version: (await enrol(id)).version,
    status: "withdrawn",
    effectiveDate,
    reason,
  });

beforeAll(async () => {
  trn = (await db().select({ t: institution.trn }).from(institution).where(eq(institution.id, RLC)))[0]!.t;
  await withActor(ADMIN_ID, "test", (tx) =>
    tx.update(institution).set({ trn: "100000000000003" }).where(eq(institution.id, RLC)),
  );
  [{ id: div }] = await db()
    .insert(division)
    .values({
      institutionId: RLC,
      academicYearId: YEAR,
      programId: JUNIOR,
      gradeId: await gradeId("GRADE-7"),
      name: TAG,
      capacity: 25,
    })
    .returning();
}, 60_000);

afterAll(async () => {
  await withActor(ADMIN_ID, "test", (tx) => tx.update(institution).set({ trn }).where(eq(institution.id, RLC)));
  if (!made.length) return;
  await db().transaction(async (tx) => {
    await tx.execute(sql`set local session_replication_role = replica`); // money rows and notes are insert-only
    const ids = sql.join(
      made.map((m) => sql`${m}::uuid`),
      sql`, `,
    );
    const planIds = (
      await tx.execute<{ id: string }>(sql`select fee_plan_id as id from enrolment where id in (${ids})`)
    ).map((r) => r.id);
    const studentIds = (
      await tx.execute<{ id: string }>(sql`select student_id as id from enrolment where id in (${ids})`)
    ).map((r) => r.id);
    const list = (xs: string[]) =>
      sql`(${sql.join(
        xs.map((x) => sql`${x}::uuid`),
        sql`, `,
      )})`;
    await tx.delete(transportNote).where(inArray(transportNote.enrolmentId, made));
    await tx.delete(busPlace).where(inArray(busPlace.enrolmentId, made));
    for (const id of buses) {
      await tx.execute(sql`delete from bus_route_area where route_id in (select id from bus_route where bus_id = ${id})`); // prettier-ignore
      await tx.delete(busRoute).where(eq(busRoute.busId, id));
      await tx.delete(busInstitution).where(eq(busInstitution.busId, id));
      await tx.delete(bus).where(eq(bus.id, id));
    }
    await tx.execute(sql`delete from refund_request where enrolment_id in (${ids})`);
    await tx.execute(sql`delete from term_entry where enrolment_id in (${ids})`);
    await tx.execute(sql`delete from document where enrolment_id in (${ids})`);
    await tx.execute(sql`delete from refund where enrolment_id in (${ids})`);
    await tx.execute(sql`delete from payment where enrolment_id in (${ids})`);
    await tx.execute(sql`delete from fee_change_note where enrolment_id in (${ids})`);
    await tx.execute(sql`delete from fee_plan_line where fee_plan_id in ${list(planIds)}`);
    await tx.execute(sql`delete from discount where fee_plan_id in ${list(planIds)}`);
    await tx.delete(enrolment).where(inArray(enrolment.id, made));
    await tx.execute(sql`delete from fee_plan where id in ${list(planIds)}`);
    await tx.delete(student).where(inArray(student.id, studentIds));
  });
  await clearNumbers(RLC);
  await dropDivisions([div]);
});

describe("a withdrawal unticks the months after its month (decision 10)", () => {
  it("effective 15 Nov 2027: Dec-Mar off on every monthly and tuition row, one-time rows stay, the note is written", async () => {
    const id = await pupil("W1");
    const before = await rowsOf(id);
    const v = await planVersion(id);
    expect(await withdraw(id, "2027-11-15")).toEqual({ ok: true, certificate: id });
    const after = await rowsOf(id);
    for (const l of after) {
      const was = before.find((b) => b.id === l.id)!;
      expect(l.monthMask, l.label).toBe(l.chargeBasis === "one_time" ? was.monthMask : was.monthMask & ~DEC_TO_MAR);
      expect(l.term).toBe(was.term);
    }
    expect(after.some((l) => l.chargeBasis === "one_time")).toBe(true);
    expect(after.filter((l) => l.chargeBasis !== "one_time").every((l) => (l.monthMask & DEC_TO_MAR) === 0)).toBe(true);
    expect(await planVersion(id)).toBe(v + 1);
    expect(await notes(id)).toMatchObject([
      {
        feePlanVersion: v + 1,
        summary: "Withdrawn from 15 Nov 2027: months after November unticked",
        note: "Family moved abroad",
        createdBy: ADMIN_ID,
      },
    ]);
    expect((await enrol(id)).status).toBe("withdrawn");
  });

  it("before the year's first month all ten are unticked; after March none", async () => {
    const early = await pupil("W2");
    const ev = await planVersion(early);
    expect(await withdraw(early, "2027-02-01")).toEqual({ ok: true });
    expect(await planVersion(early)).toBe(ev + 1);
    expect((await notes(early))[0]!.summary).toBe(
      "Withdrawn from 1 Feb 2027: all months unticked, one-time fees taken off", // Q43 A: the year never began for her
    );
    const off = await rowsOf(early);
    expect(off.filter((l) => l.chargeBasis !== "one_time").every((l) => l.monthMask === 0)).toBe(true);
    expect(off.filter((l) => l.chargeBasis === "one_time").every((l) => l.isRemoved)).toBe(true);

    const late = await pupil("W3");
    const was = { masks: await masks(late), v: await planVersion(late) };
    expect(await withdraw(late, "2028-05-01")).toEqual({ ok: true, certificate: late });
    expect(await masks(late)).toEqual(was.masks);
    expect(await planVersion(late)).toBe(was.v); // nothing changed: no version, no note
    expect(await notes(late)).toEqual([]);
    expect((await enrol(late)).status).toBe("withdrawn");
  });

  it("a failure forced after the unticks leaves every mask, the status, the version and the notes as they were", async () => {
    const id = await pupil("W4");
    const was = { masks: await masks(id), e: await enrol(id), v: await planVersion(id) };
    // the refresh is the last step of the transaction; failing it fails everything the withdrawal wrote before it
    vi.mocked(refreshDocuments).mockImplementationOnce(async () => {
      throw new Error("forced after the unticks");
    });
    await expect(withdraw(id, "2027-11-15")).rejects.toThrow("forced after the unticks");
    expect(await masks(id)).toEqual(was.masks);
    expect(await enrol(id)).toEqual(was.e);
    expect((await db().select().from(student).where(eq(student.id, was.e.studentId)))[0]!.status).toBe("active");
    expect(await planVersion(id)).toBe(was.v);
    expect(await notes(id)).toEqual([]);
  });

  it("a term paid ahead shows Overpaid once its months are unticked", async () => {
    const id = await pupil("W5");
    expect(await pay(id, 3317 + 3622, "2027-04-10")).toMatchObject({ ok: true });
    expect(await withdraw(id, "2027-11-15")).toEqual({ ok: true, certificate: id });
    const f = (await studentFees(COLLECTOR, id, "2028-01-10"))!;
    expect(f.terms[1]!.state).toBe("Overpaid"); // December's share is no longer owed
    expect(f.terms[1]!.paid).toBeGreaterThan(f.terms[1]!.total);
    await assertMoneyHeld(id);
  });

  it("a term paid ahead that the withdrawal empties shows Overpaid, before it is due too (Codex on #68)", async () => {
    const id = await pupil("W7");
    expect(await pay(id, 9655, "2027-04-10")).toMatchObject({ ok: true }); // the whole year
    expect(await withdraw(id, "2027-12-15")).toEqual({ ok: true, certificate: id }); // January to March unticked
    const f = (await studentFees(COLLECTOR, id, "2027-12-20"))!;
    expect([f.terms[2]!.total, f.terms[2]!.paid > 0, f.terms[2]!.state]).toEqual([0, true, "Overpaid"]);
    await assertMoneyHeld(id);
  });

  it("the record says what is still owed or due back, and a refund request waiting for the child says it too (gap 8)", async () => {
    const balance = async (id: string, who = COLLECTOR) => (await studentRecord(id, who))!.balance;
    const owes = await pupil("W8");
    expect(await balance(owes)).toBeNull(); // not withdrawn: nothing to settle
    expect(await pay(owes, 1000, "2027-04-10")).toMatchObject({ ok: true });
    expect(await withdraw(owes, "2027-11-15")).toEqual({ ok: true, certificate: owes });
    const charged = (await studentFees(COLLECTOR, owes, TODAY))!.terms.reduce((n, t) => n + t.total, 0);
    expect(await balance(owes)).toBe(charged - 1000);
    // not to who reads no fees here, as an officer elsewhere or not (design §9.1)
    const coordinator = rolesFor("academic_coordinator", [RLC]);
    expect(await balance(owes, { ...COLLECTOR, ...coordinator })).toBeNull();
    const elsewhere = [...coordinator.grants, { institutionId: RZG, role: "admission_officer" as const }];
    expect(await balance(owes, { ...COLLECTOR, grants: elsewhere })).toBeNull();

    const paidAll = await pupil("W9");
    expect(await pay(paidAll, 9655, "2027-04-10")).toMatchObject({ ok: true }); // the whole year
    expect(await withdraw(paidAll, "2027-11-15")).toEqual({ ok: true, certificate: paidAll });
    expect(await balance(paidAll)).toBe(charged - 9655);
    const ask = { enrolmentId: paidAll, term: 3, amount: 100, reason: "Family moved abroad" };
    expect(await requestRefund(COLLECTOR, refundRequestInput.parse(ask))).toMatchObject({ ok: true });
    const approver: AuthUser = { ...COLLECTOR, ...rolesFor("accountant", [RLC]) };
    expect((await refundRequests(approver))!.find((r) => r.enrolmentId === paidAll)).toMatchObject({
      status: "pending", // not declined by itself
      left: { on: "2027-11-15", dueBack: 9655 - charged },
    });
  });

  it("Completed changes no row, no version and no note", async () => {
    const id = await pupil("W6");
    const was = { masks: await masks(id), v: await planVersion(id) };
    const r = await changeStatus(ADMIN_ID, {
      id,
      version: (await enrol(id)).version,
      status: "completed",
      effectiveDate: "2027-11-15",
      reason: null,
    });
    expect(r).toEqual({ ok: true });
    expect(await masks(id)).toEqual(was.masks);
    expect(await planVersion(id)).toBe(was.v);
    expect(await notes(id)).toEqual([]);
  });
});

describe("back in the same year (C3; the owner, 18 Dec 2026, Q8)", () => {
  const back = async (id: string, effectiveDate: string) =>
    changeStatus(ADMIN_ID, {
      id,
      version: (await enrol(id)).version,
      status: "approved",
      effectiveDate,
      reason: null,
    });
  const terms = async (id: string) => (await studentFees(COLLECTOR, id, "2028-01-15"))!.terms;

  it("out in October, back in January: three months owed again, a refund stays, money held is receipts − refunds", async () => {
    const id = await pupil("B1");
    // March's transport unticked by hand before the child left: the return does not bring it back
    const bus = (await rowsOf(id)).find((l) => l.kind === "transport")!;
    await db()
      .update(feePlanLine)
      .set({ monthMask: bus.monthMask & ~MAR })
      .where(eq(feePlanLine.id, bus.id));
    await withActor(ADMIN_ID, "test", (tx) => refreshDocuments(tx, id, "approval")); // letter v1
    const was = { rows: await rowsOf(id), terms: await terms(id) };
    const year = was.terms.reduce((n, t) => n + t.total, 0);
    expect(await pay(id, year, "2027-04-10")).toMatchObject({ ok: true });

    expect(await withdraw(id, "2027-10-20")).toEqual({ ok: true, certificate: id });
    expect((await terms(id))[2]!.total).toBe(0);
    const accountant: AuthUser = { ...COLLECTOR, ...rolesFor("accountant", [RLC]) };
    const refunded = refundInput("2027-11-16").parse({
      enrolmentId: id,
      term: 3,
      amount: 500,
      refundedOn: "2027-11-16",
      mode: "account_transfer",
      reference: "TRF 90417",
      reason: "Family moved abroad",
    });
    expect(await refundOverpaid(accountant, refunded, "2027-11-16")).toMatchObject({ ok: true });

    expect(await back(id, "2028-01-10")).toEqual({ ok: true });
    for (const l of await rowsOf(id)) {
      const before = was.rows.find((r) => r.id === l.id)!.monthMask;
      const away = ten(0b0001100000); // November and December are not charged
      expect(l.monthMask, l.label).toBe(l.chargeBasis === "one_time" ? before : before & ~away);
      expect(l.untickedMask).toBeNull();
    }
    const now = await terms(id);
    expect(now[2]!.total).toBe(was.terms[2]!.total); // January to March, as before the child left
    expect(now[2]!.paid).toBe(was.terms[2]!.total - 500);
    expect(await db().select().from(refund).where(eq(refund.enrolmentId, id))).toHaveLength(1);
    await assertMoneyHeld(id);
    expect((await notes(id)).map((n) => n.summary)).toEqual([
      "Withdrawn from 20 Oct 2027: months after October unticked",
      "Back from 10 Jan 2028: months from January ticked again",
    ]);
    // paid already, so the withdrawal left the letter's fees; the return prints the new ones
    const letters = (await db().select().from(document).where(eq(document.enrolmentId, id)))
      .filter((d) => d.kind === "admission_letter")
      .sort((a, b) => a.version - b.version);
    expect(letters.map((d) => d.reason)).toEqual(["approval", "return"]);
  });

  it("back in the month they left, every month is charged again; leaving a second time takes off only what is on", async () => {
    const id = await pupil("B2");
    const was = await masks(id);
    expect(await withdraw(id, "2027-10-04")).toEqual({ ok: true, certificate: id });
    expect(await back(id, "2027-10-25")).toEqual({ ok: true });
    expect(await masks(id)).toEqual(was);

    expect(await withdraw(id, "2027-11-15")).toEqual({ ok: true, certificate: id });
    expect(await back(id, "2028-03-01")).toEqual({ ok: true }); // December to February are not charged
    const gone = DEC_TO_MAR & ~MAR;
    for (const l of await rowsOf(id))
      expect(l.monthMask, l.label).toBe(
        l.chargeBasis === "one_time"
          ? was.find(([r]) => r === l.id)![1]
          : (was.find(([r]) => r === l.id)![1] as number) & ~gone,
      );
    expect(JAN_TO_MAR & ~gone).toBe(MAR);
  });

  it("back with no month left to charge, the paid child's letter still drops the months away (Codex on #295)", async () => {
    const id = await pupil("B5");
    // March unticked by hand on every monthly row: a return in March finds nothing to tick again
    await db()
      .update(feePlanLine)
      .set({ monthMask: sql`${feePlanLine.monthMask} & ${~MAR}` })
      .where(and(eq(feePlanLine.feePlanId, (await enrol(id)).feePlanId), ne(feePlanLine.chargeBasis, "one_time")));
    await withActor(ADMIN_ID, "test", (tx) => refreshDocuments(tx, id, "approval"));
    expect(await pay(id, 1000, "2027-04-10")).toMatchObject({ ok: true });
    expect(await withdraw(id, "2027-10-20")).toEqual({ ok: true, certificate: id });
    const left = { masks: await masks(id), v: await planVersion(id) };

    expect(await back(id, "2028-03-10")).toEqual({ ok: true });
    expect(await masks(id)).toEqual(left.masks);
    expect(await planVersion(id)).toBe(left.v);
    const letters = (await db().select().from(document).where(eq(document.enrolmentId, id)))
      .filter((d) => d.kind === "admission_letter")
      .sort((a, b) => a.version - b.version);
    expect(letters.map((d) => d.reason)).toEqual(["approval", "return"]);
    const fees = letters.map((d) => (d.snapshot as LetterSnapshot).fees);
    expect(fees[1]).not.toEqual(fees[0]);
  });

  it("a day before they left or after the year, and a child who is not withdrawn, are refused and nothing is written", async () => {
    const id = await pupil("B3");
    expect(await back(id, "2027-11-15")).toMatchObject({
      ok: false,
      error: { code: "not_allowed", message: "An Enrolled student cannot move to Approved." },
    });
    expect(await withdraw(id, "2027-10-20")).toEqual({ ok: true, certificate: id });
    const left = { e: await enrol(id), masks: await masks(id) };
    const early = "They left on 20 Oct 2027. Choose that day or a later one.";
    expect(await back(id, "2027-10-19")).toMatchObject({
      ok: false,
      error: { code: "invalid", fields: { effectiveDate: early } },
    });
    const late = await back(id, "2028-04-01");
    expect(late).toMatchObject({ ok: false, error: { code: "invalid" } });
    expect(late.ok ? "" : late.error.message).toContain("This school year ends on 31 Mar 2028");
    expect({ e: await enrol(id), masks: await masks(id) }).toEqual(left);
  });

  it("a child placed at the other institution meanwhile is never in two years at once", async () => {
    const id = await pupil("B4");
    expect(await withdraw(id, "2027-02-01")).toEqual({ ok: true }); // before the year began: it holds no day
    const grade = await gradeId("KG-2");
    const [fp] = await db()
      .insert(feePlan)
      .values({ institutionId: RZG, academicYearId: YEAR_RZG, gradeId: grade, admissionType: "new" })
      .returning();
    const [other] = await db()
      .insert(enrolment)
      .values({
        studentId: (await enrol(id)).studentId,
        institutionId: RZG,
        academicYearId: YEAR_RZG,
        programId: BUDS,
        gradeId: grade,
        feePlanId: fp!.id,
      })
      .returning();
    made.push(other!.id);
    expect(await back(id, "2027-09-01")).toMatchObject({ ok: false, error: { code: "two_years" } });
    expect((await enrol(id)).status).toBe("withdrawn");
  });
});

describe("transport after a return (DR-07, decision 3)", () => {
  it("a withdrawal and a return leave the last day of transport alone: still riding to the year's end", async () => {
    const id = await pupil("RIDE");
    const home = await areaId("Baniyas");
    const rides = { areaId: home, transportOptIn: true, transportUntil: null };
    await withActor(ADMIN_ID, "test", (tx) => tx.update(enrolment).set(rides).where(eq(enrolment.id, id)));
    expect(await withdraw(id, "2027-11-15")).toEqual({ ok: true, certificate: id });
    expect(await enrol(id)).toMatchObject(rides);
    const e = await enrol(id);
    expect(
      await changeStatus(ADMIN_ID, {
        id,
        version: e.version,
        status: "approved",
        effectiveDate: "2027-12-01",
        reason: "Family returned",
      }),
    ).toEqual({ ok: true });
    expect(await enrol(id)).toMatchObject(rides);
    const bus = (await rowsOf(id)).find((l) => l.kind === "transport")!;
    expect(bus.monthMask & MAR).toBe(MAR);
  });
});

describe("leaving and coming back, on a bus (stage 3, task 4.8)", () => {
  const back = async (id: string, effectiveDate: string) =>
    changeStatus(ADMIN_ID, { id, version: (await enrol(id)).version, status: "approved", effectiveDate, reason: null });
  let route = { id: "", name: "" };
  beforeAll(async () => {
    const busId = await addBus([RLC]);
    buses.push(busId);
    const id = await addRoute(RLC, busId, [await areaId("Baniyas")], { name: `${TAG} Baniyas` });
    route = { id, name: `${TAG} Baniyas` };
  });

  /** A pupil who uses transport; with a place from each of `from`, the earlier ending the day before the next. */
  async function rides(label: string, from: string[] = ["2027-04-01"]) {
    const id = await pupil(label);
    const home = await areaId("Baniyas");
    await withActor(ADMIN_ID, "test", (tx) =>
      tx.update(enrolment).set({ areaId: home, transportOptIn: true }).where(eq(enrolment.id, id)),
    );
    for (const [i, firstDay] of from.entries()) {
      const next = from[i + 1];
      await db()
        .insert(busPlace)
        .values({
          enrolmentId: id,
          institutionId: RLC,
          academicYearId: YEAR,
          routeId: route.id,
          areaId: home,
          position: i + 1,
          firstDay,
          lastDay: next && new Date(Date.parse(next) - 86_400_000).toISOString().slice(0, 10),
          addedBy: ADMIN_ID,
        });
    }
    return id;
  }
  const days = async (id: string) => (await placeRows(id)).map((p) => [p.firstDay, p.lastDay, !!p.cancelledAt]);
  const bus_ = async (id: string) => (await rowsOf(id)).find((l) => l.kind === "transport")!;
  const letters = async (id: string) =>
    (await db().select().from(document).where(eq(document.enrolmentId, id))).filter((d) => d.kind === "admission_letter").length; // prettier-ignore

  it("ends the place that day, cancels one not begun, takes the months off with one version and note, and leaves the letter", async () => {
    const id = await rides("T1", ["2027-04-01", "2028-01-01"]);
    await withActor(ADMIN_ID, "test", (tx) => refreshDocuments(tx, id, "approval"));
    const v = await planVersion(id);
    expect(await withdraw(id, "2027-11-15")).toEqual({ ok: true, certificate: id });
    expect(await days(id)).toEqual([
      ["2027-04-01", "2027-11-15", false],
      ["2028-01-01", null, true],
    ]);
    // the day is still to come, so the seat is taken until it has passed (stage 4, gap 20), and free in every count then
    expect((await placesOf([id])).map((p) => p.lastDay)).toEqual(["2027-11-15"]);
    vi.useFakeTimers({ toFake: ["Date"], now: new Date("2027-11-16T08:00:00Z") });
    expect(await placesOf([id])).toEqual([]);
    vi.useRealTimers();
    expect((await bus_(id)).monthMask & DEC_TO_MAR).toBe(0);
    expect((await bus_(id)).untickedMask! & DEC_TO_MAR).toBe(DEC_TO_MAR);
    expect(await planVersion(id)).toBe(v + 1);
    expect(await notes(id)).toHaveLength(1);
    expect(await letters(id)).toBe(1); // the admission's (the owner, 30 Dec 2026)
    expect(await notesOf(id)).toEqual([{ summary: `Left the school: off the ${route.name} route`, reason: null }]);

    expect(await back(id, "2028-01-10")).toEqual({ ok: true });
    expect((await bus_(id)).monthMask & DEC_TO_MAR).toBe(JAN_TO_MAR);
    expect((await bus_(id)).untickedMask).toBeNull();
    expect(await days(id)).toEqual([
      ["2027-04-01", "2027-11-15", false],
      ["2028-01-01", null, true],
    ]);
    expect(await placesOf([id])).toMatchObject([{ lastDay: "2027-11-15" }]); // not assigned from the day of return
    expect(await planVersion(id)).toBe(v + 2);
    expect(await letters(id)).toBe(2); // back for fewer months: a letter with the new fees
    expect(await notes(id)).toHaveLength(2);
    expect((await notesOf(id)).at(-1)!.summary).toBe("Back at the school: a place is needed");
  });

  it("in the year's last month no fee moves, and the place still ends", async () => {
    const id = await rides("T2");
    const was = { masks: await masks(id), v: await planVersion(id) };
    expect(await withdraw(id, "2028-03-10")).toEqual({ ok: true, certificate: id });
    expect(await days(id)).toEqual([["2027-04-01", "2028-03-10", false]]);
    expect({ masks: await masks(id), v: await planVersion(id) }).toEqual(was);
    expect(await notes(id)).toEqual([]);
    expect(await notesOf(id)).toHaveLength(1);
  });

  it("a completed year ends the place too; a child without a place, and one without the bus, say what is true", async () => {
    const done = await rides("T3");
    const status = { status: "completed" as const, effectiveDate: "2028-03-31", reason: null };
    expect(await changeStatus(ADMIN_ID, { id: done, version: (await enrol(done)).version, ...status })).toEqual({ ok: true }); // prettier-ignore
    expect(await days(done)).toEqual([["2027-04-01", "2028-03-31", false]]);
    expect(await notesOf(done)).toEqual([]);

    const waiting = await rides("T4", []);
    expect(await withdraw(waiting, "2027-11-15")).toEqual({ ok: true, certificate: waiting });
    expect((await notesOf(waiting)).map((n) => n.summary)).toEqual(["Left the school"]);

    const walks = await pupil("T5");
    expect(await withdraw(walks, "2027-11-15")).toEqual({ ok: true, certificate: walks });
    expect(await back(walks, "2027-12-01")).toEqual({ ok: true });
    expect(await notesOf(walks)).toEqual([]);
  });

  it("Change status writes no transport line itself: with Transportation's half left out it stays as it was", async () => {
    const id = await pupil("T6");
    const was = await bus_(id);
    vi.mocked(moveForLeaving).mockImplementationOnce(async () => {});
    expect(await withdraw(id, "2027-11-15")).toEqual({ ok: true, certificate: id });
    expect(await bus_(id)).toEqual(was);
    vi.mocked(moveForLeaving).mockImplementationOnce(async () => {});
    const unticked = { monthMask: ten(1), untickedMask: ten(0b1111000000) };
    await db().update(feePlanLine).set(unticked).where(eq(feePlanLine.id, was.id));
    expect(await back(id, "2027-12-01")).toEqual({ ok: true });
    expect(await bus_(id)).toMatchObject(unticked);
  });
});

describe("what the family had asked to change (stage 4, gap 7)", () => {
  it("Health is closed when its child leaves; Contacts only when the family has no child left", async () => {
    const [first, second] = [await pupil("R1"), await pupil("R2")];
    const [a, b] = [await enrol(first), await enrol(second)];
    const familyId = await familyOf(a.studentId);
    await db().update(student).set({ familyId }).where(eq(student.id, b.studentId));
    const asks = [
      await askChange(ADMIN_ID, { familyId, about: "contacts", ask: "A new number" }),
      await askChange(ADMIN_ID, { familyId, about: "health", studentId: a.studentId, ask: "An inhaler" }),
    ];
    expect(asks).toEqual([{ ok: true }, { ok: true }]);
    const outcomes = async () =>
      (
        await db()
          .select({ about: familyRequest.about, outcome: familyRequest.outcome })
          .from(familyRequest)
          .where(eq(familyRequest.familyId, familyId))
      )
        .map((r) => `${r.about} ${r.outcome ?? "waits"}`)
        .sort();

    expect((await withdraw(first, "2027-11-15")).ok).toBe(true);
    expect(await outcomes()).toEqual(["contacts waits", "health closed"]);
    expect((await withdraw(second, "2027-11-15")).ok).toBe(true);
    expect(await outcomes()).toEqual(["contacts closed", "health closed"]);
  });
});
