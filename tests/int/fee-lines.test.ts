import "./setup";
import { rolesFor } from "./users";
import type { Role } from "@/lib/authz";
import { eq, inArray, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { aisha, aprilYear, daniel, frozenPlan, sibling, ten } from "@/tests/factories";
import type { AuthUser } from "@/lib/authz";
import { db } from "@/lib/db/client";
import { collectionList, studentFees } from "@/lib/db/collection";
import {
  academicYear,
  discount,
  division,
  enrolment,
  feeChangeNote,
  feePlan,
  feePlanLine,
  feeType,
  institution,
  unlockEvent,
} from "@/lib/db/schema";
import { withActor } from "@/lib/db/with-actor";
import { computeFeePlan, type FeeInput } from "@/lib/fees";
import { collectInput, discountInput, feeLinesInput } from "@/lib/validators/collection";
import { collectPayment } from "@/lib/workflows/collection/collect";
import { saveDiscount, saveFeeLines } from "@/lib/workflows/collection/fees";
import { changeStatus } from "@/lib/workflows/students";
import { areaId, BUDS, gradeId, JUNIOR, RLC, RZG, waiterFor, YEAR, yearOf, YEARS, dropDivisions } from "./forms";
import { assertMoneyHeld, clearNumbers } from "./money";

// The real unlock action with only the session stubbed (M13 task 8: F2's two switches record who unlocked).
const session = vi.hoisted(() => ({ user: null as unknown }));
vi.mock("@/lib/auth", () => ({ requireUser: async () => session.user }));
const { unlockAction } = await import("@/lib/actions/unlock");

// M13 task 4: saveFeeLines and saveDiscount on fictional pupils (Aisha, Daniel), `today` passed in.
const ADMIN_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const TAG = `m13fee-${Date.now()}`;
const TODAY = "2027-11-15";
const NOW = new Date("2027-11-15T10:00:00+04:00");
const DEC = ten(1 << 6);
const ALL = ten(1023); // the ten billed months
const as = (role: Role, institutionIds: string[]): AuthUser => ({
  id: ADMIN_ID,
  ...rolesFor(role, institutionIds),
  isActive: true,
  institutionIds,
});
const COLLECTOR = as("admission_officer", [RLC, RZG]);
const SUPER = as("super_admin", []);
const OFFICER = as("admission_officer", [RLC]);

let div = "";
const made: string[] = [];

/**
 * A frozen plan from a fixture: tuition, and every other line an own particular. The fixture's transport line is a
 * monthly particular "Lunch" of the same figures, since F2 no longer changes transport (stage 3, DR-68); `bus` keeps it
 * as the real transport row with its area.
 */
async function pupil(
  label: string,
  o: { who?: FeeInput; withDivision?: boolean; unfrozen?: boolean; bus?: true } = {},
) {
  const input = o.who ?? aisha;
  const isDaniel = input === daniel;
  const inst = isDaniel ? RZG : RLC;
  const grade = await gradeId(isDaniel ? "KG-1" : "GRADE-7");
  const plan = computeFeePlan(input);
  const [fp] = await db()
    .insert(feePlan)
    .values({
      institutionId: inst,
      academicYearId: yearOf(inst),
      gradeId: grade,
      admissionType: input.admissionType,
      ...(!o.unfrozen && frozenPlan()),
    })
    .returning();
  const home = await areaId(isDaniel ? "Al Wathba" : "Baniyas", inst);
  await db()
    .insert(feePlanLine)
    .values(
      plan.lines.map((l, i) => ({
        feePlanId: fp!.id,
        kind: l.kind === "tuition" || (l.kind === "transport" && o.bus) ? l.kind : ("adhoc" as const),
        areaId: l.kind === "transport" && o.bus ? home : null,
        label: l.kind === "transport" && !o.bus ? "Lunch" : l.label,
        chargeBasis: l.basis,
        amount: l.amount,
        standardAmount: l.kind === "tuition" || (l.kind === "transport" && o.bus) ? l.amount : null,
        sortOrder: i,
        monthMask: l.months,
        term: l.term ?? null,
      })),
    );
  if (input.discounts?.length)
    await db()
      .insert(discount)
      .values(
        (input.discounts ?? []).map((d) => ({
          feePlanId: fp!.id,
          kind: d.kind,
          name: d.name,
          percent: d.percent,
          flatAmount: d.flat,
          createdBy: ADMIN_ID,
        })),
      );
  const [r] = await db().execute<{ id: string }>(sql`
    with f as (insert into family default values returning id),
    s as (insert into student (family_id, admission_no, full_name, dob, gender, status)
      values ((select id from f), ${`${TAG.toUpperCase()}-${label}`}, ${`${TAG} ${label}`}, '2015-01-01', 'girl', 'active') returning id)
    insert into enrolment (student_id, academic_year_id, institution_id, program_id, grade_id, admission_type,
      admission_date, fee_plan_id, status, division_id)
    select s.id, ${yearOf(inst)}, ${inst}, ${isDaniel ? BUDS : JUNIOR}, ${grade}, ${input.admissionType}::admission_type,
      '2027-04-01', ${fp!.id},
      ${o.withDivision ? "enrolled" : "approved"}::enrolment_status, ${o.withDivision ? div : null}::uuid from s returning id`);
  made.push(r!.id);
  return r!.id;
}

const pay = (enrolmentId: string, amount: number, receivedOn: string) =>
  collectPayment(
    COLLECTOR,
    collectInput.parse({ enrolmentId, amount, mode: "pos", reference: "POS-1", receivedOn }),
    TODAY,
    NOW,
  );
const rowsOf = async (id: string) => {
  const [e] = await db().select().from(enrolment).where(eq(enrolment.id, id));
  return db().select().from(feePlanLine).where(eq(feePlanLine.feePlanId, e!.feePlanId));
};
const lineOf = async (id: string, pick: (l: Awaited<ReturnType<typeof rowsOf>>[number]) => boolean) =>
  (await rowsOf(id)).find(pick)!;
const lunch = (id: string) => lineOf(id, (l) => l.label === "Lunch");
const planIdOf = async (id: string) =>
  (await db().select({ p: enrolment.feePlanId }).from(enrolment).where(eq(enrolment.id, id)))[0]!.p;
const versionOf = async (id: string) =>
  (
    await db()
      .select({ v: feePlan.version })
      .from(feePlan)
      .where(eq(feePlan.id, await planIdOf(id)))
  )[0]!.v;
const notes = (id: string) => db().select().from(feeChangeNote).where(eq(feeChangeNote.enrolmentId, id));
const totals = async (id: string) => (await studentFees(COLLECTOR, id, TODAY))!;
const termTotals = async (id: string) => (await totals(id)).terms.map((t) => t.total);

const lines = (id: string, version: number, over: Record<string, unknown> = {}, who = COLLECTOR, today = TODAY) =>
  saveFeeLines(who, feeLinesInput.parse({ enrolmentId: id, version, ...over }), today);
/** One save of the student's current version. */
const save = async (id: string, over: Record<string, unknown> = {}, who = COLLECTOR, today = TODAY) =>
  lines(id, await versionOf(id), over, who, today);
const setDiscount = async (id: string, over: Record<string, unknown>, who = COLLECTOR) =>
  saveDiscount(who, discountInput.parse({ enrolmentId: id, version: await versionOf(id), ...over }));

/** Aisha with Term 1 paid 3,317 and Term 2 paid 2,000. */
async function aishaPaid(label: string) {
  const id = await pupil(label);
  expect(await pay(id, 3317, "2027-04-10")).toMatchObject({ ok: true });
  expect(await pay(id, 2000, "2027-09-05")).toMatchObject({ ok: true });
  return id;
}

const trn = new Map<string, string | null>();
beforeAll(async () => {
  for (const id of [RLC, RZG]) {
    trn.set(id, (await db().select({ t: institution.trn }).from(institution).where(eq(institution.id, id)))[0]!.t);
    await withActor(ADMIN_ID, "test", (tx) =>
      tx.update(institution).set({ trn: "100000000000003" }).where(eq(institution.id, id)),
    );
  }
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
  for (const [id, t] of trn)
    await withActor(ADMIN_ID, "test", (tx) => tx.update(institution).set({ trn: t }).where(eq(institution.id, id)));
  if (!made.length) return;
  // the money rows are insert-only (a trigger), so they go with the triggers off, as in the M12 tests
  await db().transaction(async (tx) => {
    await tx.execute(sql`set local session_replication_role = replica`);
    const ids = sql.join(
      made.map((m) => sql`${m}::uuid`),
      sql`, `,
    );
    const planIds = (
      await tx.execute<{ id: string }>(sql`select fee_plan_id as id from enrolment where id in (${ids})`)
    ).map((r) => r.id);
    const plans = sql`(${sql.join(
      planIds.map((p) => sql`${p}::uuid`),
      sql`, `,
    )})`;
    const studentIds = (
      await tx.execute<{ id: string }>(sql`select student_id as id from enrolment where id in (${ids})`)
    ).map((r) => r.id);
    const students = sql`(${sql.join(
      studentIds.map((p) => sql`${p}::uuid`),
      sql`, `,
    )})`;
    await tx.execute(sql`delete from term_entry where enrolment_id in (${ids})`);
    await tx.execute(sql`delete from document where enrolment_id in (${ids})`);
    await tx.execute(sql`delete from payment where enrolment_id in (${ids})`);
    await tx.execute(sql`delete from fee_change_note where enrolment_id in (${ids})`);
    await tx.execute(sql`delete from unlock_event where record_id in (${ids})`);
    // the foreign keys do not cascade with the triggers off
    await tx.execute(sql`delete from fee_plan_line where fee_plan_id in ${plans}`);
    await tx.execute(sql`delete from discount where fee_plan_id in ${plans}`);
    await tx.delete(enrolment).where(inArray(enrolment.id, made));
    await tx.execute(sql`delete from fee_plan where id in ${plans}`);
    await tx.execute(sql`delete from student where id in ${students}`);
  });
  for (const id of [RLC, RZG]) await clearNumbers(id); // receipts took numbers
  await dropDivisions([div]);
});

describe("saveFeeLines: unticking months (plan M13 decision 3)", () => {
  it("Aisha after payments unticks December of a monthly fee with a reason: Term 2 3,622 → 3,292, year 9,325", async () => {
    const id = await aishaPaid("A1");
    expect(await termTotals(id)).toEqual([3317, 3622, 2716]);
    const t = await lunch(id);
    const v = await versionOf(id);
    const r = await lines(id, v, { rows: [{ id: t.id, mask: ALL & ~DEC }], reason: "family away in December" });
    expect(r).toEqual({ ok: true, version: v + 1, changed: true });
    const f = await totals(id);
    expect(f.terms.map((x) => x.total)).toEqual([3317, 3292, 2716]);
    expect(f.year.total).toBe(9325);
    expect(f.year.dueNow).toBe(3292 - 2000); // Term 2 owes what is left of the new total; pending follows
    expect((await lunch(id)).monthMask).toBe(ALL & ~DEC);
    expect(await notes(id)).toMatchObject([
      {
        feePlanVersion: v + 1,
        summary: "unticked December Lunch (330) · Term 2 3,622 → 3,292",
        note: "family away in December",
        createdBy: ADMIN_ID,
      },
    ]);
    await assertMoneyHeld(id);
  });

  it("the same save without a reason is refused once paid; before any payment it saves with no reason", async () => {
    const paid = await aishaPaid("A2");
    const v = await versionOf(paid);
    const t = await lunch(paid);
    expect(await lines(paid, v, { rows: [{ id: t.id, mask: ALL & ~DEC }] })).toEqual({
      ok: false,
      code: "reason_needed",
    });
    expect(await lines(paid, v, { rows: [{ id: t.id, mask: ALL & ~DEC }], reason: "   " })).toEqual({
      ok: false,
      code: "reason_needed",
    }); // blank after trimming
    expect(await versionOf(paid)).toBe(v);
    expect((await lunch(paid)).monthMask).toBe(ALL);
    expect(await notes(paid)).toEqual([]);
    await assertMoneyHeld(paid);

    const fresh = await pupil("A3");
    const ft = await lunch(fresh);
    expect(await save(fresh, { rows: [{ id: ft.id, mask: ALL & ~DEC }] })).toMatchObject({ ok: true });
    expect(await notes(fresh)).toMatchObject([{ note: null, summary: expect.stringContaining("unticked December") }]);
  });

  it("Daniel pays Term 2 and then Nov-Dec of a monthly fee is unticked: terms 3,840 · 3,160 · 2,940, Term 2 Overpaid 760", async () => {
    const id = await pupil("D1", { who: daniel });
    expect(await termTotals(id)).toEqual([3840, 3920, 2940]);
    expect(await pay(id, 3840, "2027-04-10")).toMatchObject({ ok: true, split: [3840, 0, 0] });
    expect(await pay(id, 3920, "2027-09-05")).toMatchObject({ ok: true, split: [0, 3920, 0] });
    const t = await lunch(id);
    expect(
      await save(id, { rows: [{ id: t.id, mask: ten(1023 & ~(3 << 5)) }], reason: "away in November" }),
    ).toMatchObject({
      ok: true,
    });
    const f = await totals(id);
    expect(f.terms.map((x) => x.total)).toEqual([3840, 3160, 2940]);
    expect(f.terms[1]).toMatchObject({ total: 3160, paid: 3920, state: "Overpaid", overpaid: 760 });
    expect(f.terms.map((x) => x.overpaid)).toEqual([0, 760, 0]);
    await assertMoneyHeld(id);
  });

  it("Q23 A: a term overpaid before it is due reads Overpaid, and the student is under Overpaid, not Nothing due", async () => {
    const id = await pupil("Q23", { withDivision: true });
    expect(await termTotals(id)).toEqual([3317, 3622, 2716]);
    expect(await pay(id, 3317, "2027-04-10")).toMatchObject({ ok: true, split: [3317, 0, 0] });
    expect(await pay(id, 3622, "2027-09-05")).toMatchObject({ ok: true, split: [0, 3622, 0] });
    expect(await pay(id, 2716, "2027-11-01")).toMatchObject({ ok: true, split: [0, 0, 2716] }); // Term 3 ahead
    const t = await lunch(id);
    expect(
      await save(id, { rows: [{ id: t.id, mask: ten(1023 & ~(1 << 7)) }], reason: "away in January" }),
    ).toMatchObject({
      ok: true,
    });
    const f = await totals(id);
    expect(f.terms.map((x) => [x.due, x.state])).toEqual([
      [true, "Paid"],
      [true, "Paid"],
      [false, "Overpaid"],
    ]);
    const list = (payment: "paid" | "overpaid") =>
      collectionList(COLLECTOR, { yearIds: YEARS, divisionId: div, payment }, TODAY);
    const overpaid = await list("overpaid");
    const paid = await list("paid");
    expect(overpaid.rows.map((r) => r.id)).toContain(id);
    expect(paid.rows.map((r) => r.id)).not.toContain(id);
    expect(paid.counts.paid).toBe(paid.rows.length);
    expect(overpaid.counts.overpaid).toBe(overpaid.rows.length);
    await assertMoneyHeld(id);
  });

  it("cannot untick every tuition month, even with a reason", async () => {
    const id = await aishaPaid("A5");
    const tuition = await lineOf(id, (l) => l.kind === "tuition");
    const version = await versionOf(id);
    expect(await lines(id, version, { rows: [{ id: tuition.id, mask: 0 }], reason: "Away" })).toMatchObject({
      ok: false,
      code: "no_tuition_month",
    });
    expect(await versionOf(id)).toBe(version);
    expect(await notes(id)).toEqual([]);
  });

  it("an unchanged save writes nothing: no version, no note, no reason asked", async () => {
    const id = await aishaPaid("A4");
    const t = await lunch(id);
    const v = await versionOf(id);
    expect(await lines(id, v, { rows: [{ id: t.id, mask: ALL, amount: 330, removed: false }] })).toEqual({
      ok: true,
      version: v,
      changed: false,
    });
    expect(await versionOf(id)).toBe(v);
    expect(await notes(id)).toEqual([]);
  });
});

describe("saveFeeLines: + Add fee (15 Nov 2027)", () => {
  it("a one-time 120 lands in Term 2 and a monthly 50 is ticked Nov-Mar", async () => {
    const id = await pupil("B1");
    const trip = { type: "particular", label: "Field trip", basis: "one_time", amount: 120 };
    expect(await save(id, { add: trip })).toMatchObject({ ok: true });
    expect(await lineOf(id, (l) => l.label === "Field trip")).toMatchObject({
      kind: "adhoc",
      chargeBasis: "one_time",
      term: 2,
      amount: 120,
      standardAmount: null,
    });
    expect(await termTotals(id)).toEqual([3317, 3742, 2716]);
    const swim = { type: "particular", label: "Swim club", basis: "monthly", amount: 50 };
    expect(await save(id, { add: swim })).toMatchObject({ ok: true });
    expect(await lineOf(id, (l) => l.label === "Swim club")).toMatchObject({
      chargeBasis: "monthly",
      term: null,
      monthMask: ten(0b1111100000),
      amount: 50,
    });
    expect(await termTotals(id)).toEqual([3317, 3842, 2866]);
    expect((await totals(id)).year.total).toBe(10025);
    expect((await notes(id)).map((n) => n.summary)).toEqual([
      "added Field trip (120) · Term 2 3,622 → 3,742",
      "added Swim club (250) · Term 2 3,742 → 3,842 · Term 3 2,716 → 2,866",
    ]);
  });
});

describe("saveFeeLines: transport is Transportation's (stage 3, DR-68)", () => {
  it("a posted transport row is refused whatever it carries, not ignored, and nothing else of that save happens", async () => {
    const id = await pupil("B2", { bus: true });
    const [t, tuition] = [
      await lineOf(id, (l) => l.kind === "transport"),
      await lineOf(id, (l) => l.kind === "tuition"),
    ];
    const before = { rows: await rowsOf(id), v: await versionOf(id) };
    const trip = { type: "particular", label: "Trip", basis: "one_time", amount: 20 };
    const own = { id: tuition.id, mask: ten(0b0111111111) };
    for (const posted of [
      { id: t.id },
      { id: t.id, mask: ALL },
      { id: t.id, mask: ALL & ~DEC },
      { id: t.id, amount: 400 },
      { id: t.id, figures: Array(12).fill(null) },
    ])
      expect(await save(id, { rows: [own, posted], add: trip })).toEqual({ ok: false, code: "invalid" });
    expect({ rows: await rowsOf(id), v: await versionOf(id) }).toEqual(before);
    expect(await notes(id)).toEqual([]);
    // the other rows still save, and the transport row is left as it is
    expect(await save(id, { rows: [own], add: trip })).toMatchObject({ ok: true });
    expect(await lineOf(id, (l) => l.kind === "transport")).toEqual(t);
  });

  it("there is no transport to add: the save's shape has none", async () => {
    const add = { type: "transport", areaId: await areaId("Al Wathba") };
    expect(feeLinesInput.safeParse({ enrolmentId: crypto.randomUUID(), version: 1, add }).success).toBe(false);
  });
});

describe("saveFeeLines: a month's own figure and an added fee's months or term (owner, 7 Dec 2026, ADR-038)", () => {
  /** A slot for each month of the year, April first: `v` in month `i`, the usual figure elsewhere. */
  const fig = (i: number, v: number) => Array.from({ length: 12 }, (_, j) => (j === i ? v : null));
  const SEP = 5;
  const DEC_I = 8;

  it("tuition September at 600 moves Term 2 only; blank again is back to the usual figures", async () => {
    const id = await pupil("N1");
    const tuition = await lineOf(id, (l) => l.kind === "tuition");
    expect(await save(id, { rows: [{ id: tuition.id, figures: fig(SEP, 600) }] })).toMatchObject({ ok: true });
    expect((await lineOf(id, (l) => l.kind === "tuition")).monthAmounts).toEqual(fig(SEP, 600));
    expect(await termTotals(id)).toEqual([3317, 3696, 2716]);
    expect((await totals(id)).lines.find((l) => l.kind === "tuition")!.figures[SEP]).toBe(600);
    expect((await notes(id)).at(-1)!.summary).toBe("tuition fee September set to 600 · Term 2 3,622 → 3,696");
    // all blank: no figures kept, the plan prices as before
    expect(await save(id, { rows: [{ id: tuition.id, figures: Array(12).fill(null) }] })).toMatchObject({ ok: true });
    expect((await lineOf(id, (l) => l.kind === "tuition")).monthAmounts).toBeNull();
    expect(await termTotals(id)).toEqual([3317, 3622, 2716]);
  });

  it("a monthly fee's December at 200: Term 2 3,622 → 3,492; the same figures again change nothing", async () => {
    const id = await pupil("N2");
    const t = await lunch(id);
    expect(await save(id, { rows: [{ id: t.id, figures: fig(DEC_I, 200) }] })).toMatchObject({ ok: true });
    expect(await termTotals(id)).toEqual([3317, 3492, 2716]);
    const v = await versionOf(id);
    expect(await save(id, { rows: [{ id: t.id, figures: fig(DEC_I, 200) }] })).toEqual({
      ok: true,
      version: v,
      changed: false,
    });
  });

  it("refuses figures on a one-time line, and a figure that is not whole dirhams", async () => {
    const id = await pupil("N3");
    const once = await lineOf(id, (l) => l.chargeBasis === "one_time");
    expect(await save(id, { rows: [{ id: once.id, figures: fig(SEP, 10) }] })).toEqual({ ok: false, code: "invalid" });
    const t = await lunch(id);
    expect(() =>
      feeLinesInput.parse({ enrolmentId: id, version: 1, rows: [{ id: t.id, figures: fig(SEP, 10.5) }] }),
    ).toThrow();
    const tooLong = Array(32).fill(null); // a year is at most 31 months
    expect(() =>
      feeLinesInput.parse({ enrolmentId: id, version: 1, rows: [{ id: t.id, figures: tooLong }] }),
    ).toThrow();
  });

  it("an added monthly fee keeps the months chosen, a one-time fee the term chosen", async () => {
    const id = await pupil("N4");
    const JAN_MAR = ten(0b1110000000);
    const club = { type: "particular", label: "Robotics club", basis: "monthly", amount: 40, months: JAN_MAR };
    expect(await save(id, { add: club })).toMatchObject({ ok: true });
    expect(await lineOf(id, (l) => l.label === "Robotics club")).toMatchObject({ monthMask: JAN_MAR, term: null });
    const exam = { type: "particular", label: "Exam fee", basis: "one_time", amount: 90, term: 3 };
    expect(await save(id, { add: exam })).toMatchObject({ ok: true });
    expect(await lineOf(id, (l) => l.label === "Exam fee")).toMatchObject({ term: 3 });
    expect(await termTotals(id)).toEqual([3317, 3622, 2716 + 3 * 40 + 90]);
  });
});

describe("saveFeeLines: the months are the plan's own (ADR-050)", () => {
  it("a month the year bills later leaves an approved child as they were, and cannot be ticked for them", async () => {
    const JUL = 1 << 3;
    const id = await pupil("Y1");
    const before = await totals(id);
    const t = await lunch(id);
    const tuition = await lineOf(id, (l) => l.kind === "tuition");
    const v = await versionOf(id);
    const bill = (termMonths: [number, number, number]) =>
      withActor(ADMIN_ID, "test", (tx) => tx.update(academicYear).set({ termMonths }).where(eq(academicYear.id, YEAR)));
    await bill([0b111, (0b1111 << 5) | JUL, 0b111 << 9]); // July joins Term 2
    try {
      const after = await totals(id);
      expect(after.terms.map((x) => x.total)).toEqual(before.terms.map((x) => x.total)); // Term 2 is still four months
      expect(after.lines.map((l) => l.figures)).toEqual(before.lines.map((l) => l.figures));
      const july = Array.from({ length: 12 }, (_, b) => (b === 3 ? 50 : null));
      for (const rows of [[{ id: t.id, mask: ALL | JUL }], [{ id: tuition.id, figures: july }]])
        expect(await lines(id, v, { rows })).toEqual({ ok: false, code: "invalid" });
      const club = { type: "particular", label: "July club", basis: "monthly", amount: 50, months: JUL };
      expect(await lines(id, v, { add: club })).toEqual({ ok: false, code: "invalid" });
      expect(await versionOf(id)).toBe(v);
    } finally {
      await bill([...aprilYear.termMonths]); // the seed's own again, whatever happened
    }
  });
});

describe("saveFeeLines: amounts, removal and refusals", () => {
  it("a one-time line is removed, then given back with another amount; a monthly amount is set", async () => {
    const id = await pupil("C1");
    const books = await lineOf(id, (l) => l.label.startsWith("Books"));
    expect(await save(id, { rows: [{ id: books.id, removed: true }] })).toMatchObject({ ok: true });
    expect((await lineOf(id, (l) => l.id === books.id)).isRemoved).toBe(true); // the row stays
    expect((await totals(id)).year.total).toBe(9055);
    expect(await save(id, { rows: [{ id: books.id, removed: false, amount: 650 }] })).toMatchObject({ ok: true });
    expect(await lineOf(id, (l) => l.id === books.id)).toMatchObject({ isRemoved: false, amount: 650 });
    expect((await totals(id)).year.total).toBe(9705);
    const t = await lunch(id);
    // as a fee type's line, so there is a standard amount to move away from
    const [type] = await db().select().from(feeType).where(eq(feeType.academicYearId, YEAR)).limit(1);
    await db()
      .update(feePlanLine)
      .set({ kind: "fee_type", feeTypeId: type!.id, standardAmount: 330 })
      .where(eq(feePlanLine.id, t.id));
    expect(await save(id, { rows: [{ id: t.id, amount: 400 }] })).toMatchObject({ ok: true });
    expect(await lunch(id)).toMatchObject({ amount: 400, standardAmount: 330, isOverridden: true });
    expect((await totals(id)).year.total).toBe(9705 + 700);
    expect((await notes(id)).at(-1)!.summary).toContain("Lunch set to 400");
    expect(await save(id, { rows: [{ id: t.id, amount: 330 }] })).toMatchObject({ ok: true });
    expect((await lunch(id)).isOverridden).toBe(false); // back at the standard
  });

  it("a monthly line removed on screen 6 before approval comes back by ticking its months (Codex on #68)", async () => {
    const id = await pupil("R1");
    const t = await lunch(id);
    await withActor(ADMIN_ID, "test", (tx) =>
      tx.update(feePlanLine).set({ isRemoved: true }).where(eq(feePlanLine.id, t.id)),
    );
    const without = await termTotals(id);
    const r = await save(id, { rows: [{ id: t.id, mask: ten(0b1111000000) }] }); // December to March
    expect(r).toMatchObject({ ok: true, changed: true });
    const back = (await rowsOf(id)).find((x) => x.id === t.id)!;
    expect([back.isRemoved, back.monthMask]).toEqual([false, ten(0b1111000000)]);
    const withT = await termTotals(id);
    expect(withT[0]).toBe(without[0]);
    expect(withT[1] - without[1]).toBe(t.amount); // December
    expect(withT[2] - without[2]).toBe(3 * t.amount); // January to March
  });

  it("refuses tuition removed or priced, a mask on a one-time line, a monthly line removed, an unknown or repeated row", async () => {
    const id = await pupil("C2");
    const v = await versionOf(id);
    const tuition = await lineOf(id, (l) => l.kind === "tuition");
    const books = await lineOf(id, (l) => l.label.startsWith("Books"));
    const robotics = await lineOf(id, (l) => l.chargeBasis === "monthly" && l.kind === "adhoc");
    for (const rows of [
      [{ id: tuition.id, removed: true }],
      [{ id: tuition.id, amount: 1 }],
      [{ id: books.id, mask: 1 }],
      [{ id: robotics.id, removed: true }],
      [{ id: crypto.randomUUID(), mask: 1 }],
      [
        { id: robotics.id, mask: 1 },
        { id: robotics.id, mask: 3 },
      ],
      [{ id: robotics.id }, { id: robotics.id, mask: 3 }], // a repeat after an entry that changes nothing
    ])
      expect(await lines(id, v, { rows })).toEqual({ ok: false, code: "invalid" });
    // tuition's months may be ticked (the plan's rule for monthly and tuition rows)
    expect(await lines(id, v, { rows: [{ id: tuition.id, mask: ten(0b0111111111) }] })).toMatchObject({ ok: true });
    expect(await versionOf(id)).toBe(v + 1);
  });

  it("a stale version is refused and nothing changes", async () => {
    const id = await pupil("C3");
    const v = await versionOf(id);
    const t = await lunch(id);
    expect(await lines(id, v + 1, { rows: [{ id: t.id, mask: 0 }] })).toEqual({ ok: false, code: "stale" });
    expect(await versionOf(id)).toBe(v);
    expect((await lunch(id)).monthMask).toBe(ALL);
  });

  it("a plan that is not frozen is refused", async () => {
    const id = await pupil("C4", { unfrozen: true });
    expect(await lines(id, await versionOf(id), {})).toEqual({ ok: false, code: "not_frozen" });
  });
});

describe("a completed year (stage 1, PR 8; DR-60)", () => {
  it("its fees and discounts stay as they are, and money on what is owed still goes through", async () => {
    const id = await pupil("C5", { withDivision: true });
    const [e] = await db().select().from(enrolment).where(eq(enrolment.id, id));
    const done = { status: "completed" as const, effectiveDate: TODAY, reason: null };
    expect(await changeStatus(ADMIN_ID, { id, version: e!.version, ...done })).toEqual({ ok: true });
    const v = await versionOf(id);
    const trip = { type: "particular", label: "Trip", basis: "one_time", amount: 20 };
    expect(await save(id, { add: trip })).toEqual({ ok: false, code: "completed" });
    expect(await setDiscount(id, { name: "Staff child", percent: 2 })).toEqual({ ok: false, code: "completed" });
    expect(await versionOf(id)).toBe(v);
    expect(await pay(id, 500, TODAY)).toMatchObject({ ok: true });
    await assertMoneyHeld(id);
  });
});

describe("saveDiscount", () => {
  it("the officer's discount re-prices tuition across its months; clearing it takes it off", async () => {
    const id = await aishaPaid("E1");
    const before = await termTotals(id);
    expect(await setDiscount(id, { name: "Staff child", percent: 10, flat: 0 })).toEqual({
      ok: false,
      code: "reason_needed",
    });
    const reason = "approved by principal";
    expect(await setDiscount(id, { name: "Staff child", percent: 10, flat: 0, reason })).toMatchObject({ ok: true });
    const officer = { kind: "officer", name: "Staff child", percent: 10, flat: 0 } as const;
    expect(await termTotals(id)).toEqual(computeFeePlan({ ...aisha, discounts: [sibling, officer] }).terms);
    expect(await termTotals(id)).not.toEqual(before);
    const planId = await planIdOf(id);
    expect(await db().select().from(discount).where(eq(discount.feePlanId, planId))).toHaveLength(2);
    const [n] = await notes(id);
    expect(n).toMatchObject({ note: reason });
    expect(n!.summary).toMatch(/^officer discount Staff child 10% · Term 1 /);

    const cleared = { name: "", percent: 0, flat: 0, reason: "withdrawn offer" };
    expect(await setDiscount(id, cleared)).toMatchObject({ ok: true });
    expect(await termTotals(id)).toEqual(computeFeePlan({ ...aisha, discounts: [sibling] }).terms);
    expect((await notes(id)).at(-1)!.summary).toMatch(/^officer discount removed · /);
    await assertMoneyHeld(id);
  });

  it("an unchanged discount writes nothing, and a stale version is refused", async () => {
    const id = await pupil("E2");
    const v = await versionOf(id);
    expect(await setDiscount(id, { name: "Staff child", percent: 5, flat: 100 })).toEqual({
      ok: true,
      version: v,
      changed: false,
    });
    const stale = discountInput.parse({ enrolmentId: id, version: v + 1, name: "Staff child", percent: 9 });
    expect(await saveDiscount(COLLECTOR, stale)).toEqual({ ok: false, code: "stale" });
    expect(await notes(id)).toEqual([]);
  });
});

describe("who may save", () => {
  it("the super admin saves; the officer saves with or without a division; the accountant is refused", async () => {
    const id = await pupil("F1");
    const t = await lunch(id);
    expect(await save(id, { rows: [{ id: t.id, mask: ten(1022) }] }, SUPER)).toMatchObject({ ok: true });
    const trip = { type: "particular", label: "Trip", basis: "one_time", amount: 20 };
    expect(await save(id, { add: trip }, OFFICER)).toMatchObject({ ok: true });
    expect(await setDiscount(id, { name: "Staff child", percent: 2 }, OFFICER)).toMatchObject({ ok: true });

    const placed = await pupil("F2", { withDivision: true });
    const pt = await lunch(placed);
    const v = await versionOf(placed);
    // changed with the owner's decision of 7 Dec 2026: the officer also saves once a division is set
    const READER = as("accountant", [RLC, RZG]);
    expect(await save(placed, { rows: [{ id: pt.id, mask: 0 }] }, READER)).toEqual({ ok: false, code: "out_of_scope" });
    expect(await setDiscount(placed, { name: "X", percent: 1 }, READER)).toEqual({ ok: false, code: "out_of_scope" });
    expect(await versionOf(placed)).toBe(v);
    expect(await save(placed, { rows: [{ id: pt.id, mask: 0 }] }, OFFICER)).toMatchObject({ ok: true });
    expect(await setDiscount(placed, { name: "X", percent: 1 }, OFFICER)).toMatchObject({ ok: true });
    expect(await versionOf(placed)).toBe(v + 2);
  });

  it("the officer's unlock follows the saves' scope: allowed with a division; the accountant's is refused and nothing recorded", async () => {
    const id = await pupil("F8");
    const placed = await pupil("F9", { withDivision: true });
    session.user = OFFICER;
    expect(await unlockAction("enrolment", "fee_lines", id)).toEqual({ ok: true });
    // changed with the owner's decision of 7 Dec 2026: was refused once there is a division
    for (const section of ["fee_lines", "discounts"])
      expect(await unlockAction("enrolment", section, placed)).toEqual({ ok: true });
    session.user = as("accountant", [RLC, RZG]);
    for (const section of ["fee_lines", "discounts"])
      expect(await unlockAction("enrolment", section, id)).toMatchObject({ ok: false });
    expect(await db().select().from(unlockEvent).where(eq(unlockEvent.recordId, id))).toHaveLength(1);
  });

  it("the coordinator and another institution's accountant are refused, and nothing changes", async () => {
    const id = await pupil("F3");
    const v = await versionOf(id);
    const t = await lunch(id);
    for (const who of [as("academic_coordinator", [RLC]), as("accountant", [RZG]), { ...COLLECTOR, isActive: false }]) {
      expect(await save(id, { rows: [{ id: t.id, mask: 0 }] }, who)).toEqual({ ok: false, code: "out_of_scope" });
      expect(await setDiscount(id, { name: "X", percent: 1 }, who)).toEqual({ ok: false, code: "out_of_scope" });
    }
    expect(await versionOf(id)).toBe(v);
    expect(await notes(id)).toEqual([]);
  });
});

describe("a save and a payment queue", () => {
  /** A transaction that makes `change` to the student's plan and holds it open until `release`. */
  async function held(id: string, change: (tx: Parameters<Parameters<typeof withActor>[2]>[0]) => Promise<unknown>) {
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    let ready!: () => void;
    const holding = new Promise<void>((r) => (ready = r));
    const run = withActor(ADMIN_ID, "test", async (tx) => {
      await change(tx);
      ready();
      await gate;
    });
    await holding;
    return { release, run };
  }

  it("a save waits for a payment in flight (enrolment, then plan) and then completes", async () => {
    const id = await pupil("G1");
    const planId = await planIdOf(id);
    const t = await lunch(id);
    const v = await versionOf(id);
    const inFlight = await held(id, async (tx) => {
      await tx.execute(sql`select 1 from enrolment where id = ${id} for update`);
      await tx.execute(sql`select 1 from fee_plan where id = ${planId} for update`);
    });
    const saving = lines(id, v, { rows: [{ id: t.id, mask: ten(1022) }] });
    try {
      expect(await waiterFor(sql`locktype = 'transactionid'`)).not.toBeNull(); // it waits, never reads around
    } finally {
      inFlight.release();
    }
    await inFlight.run;
    expect(await saving).toEqual({ ok: true, version: v + 1, changed: true });
  });

  it("a save in flight holds the next one back, which then sees the new version: stale", async () => {
    const id = await pupil("G2");
    const planId = await planIdOf(id);
    const t = await lunch(id);
    const v = await versionOf(id);
    const first = await held(id, (tx) =>
      tx.execute(sql`update fee_plan set version = version + 1 where id = ${planId}`),
    );
    const second = lines(id, v, { rows: [{ id: t.id, mask: ten(1022) }] });
    try {
      expect(await waiterFor(sql`locktype = 'transactionid'`)).not.toBeNull();
    } finally {
      first.release();
    }
    await first.run;
    expect(await second).toEqual({ ok: false, code: "stale" });
    expect((await lunch(id)).monthMask).toBe(ALL);
    expect(await notes(id)).toEqual([]);
  });
});

describe("F2: the activity and the switches (M13 task 8)", () => {
  it("each save is a line in Activity, newest first, worded like the wireframe, beside the payments", async () => {
    const id = await aishaPaid("H1");
    const t = await lunch(id);
    await save(id, { rows: [{ id: t.id, mask: ALL & ~DEC }], reason: "family away in December" });
    await setDiscount(id, { name: "Staff child", percent: 5, reason: "staff child" });
    const f = await totals(id);
    const changes = f.activity.filter((a) => a.title?.startsWith("unlocked"));
    expect(changes.map((a) => a.title)).toEqual(["unlocked discounts", "unlocked fee lines"]);
    expect(changes.every((a) => a.actorName)).toBe(true);
    expect(changes[0]!.notes.slice(0, 2)).toEqual(["officer discount Staff child 5%", "reason: staff child"]);
    expect(changes[0]!.notes[2]).toMatch(/^Term/);
    expect(changes[1]!.notes).toEqual([
      "unticked December Lunch (330)",
      "reason: family away in December",
      "Term 2 3,622 → 3,292",
    ]);
    expect(f.activity.filter((a) => a.title?.startsWith("collected"))).toHaveLength(2); // the payments sit in the same list
    expect(f.plan!.version).toBe(await versionOf(id));
  });

  it("the unlock records the actor, the enrolment and the section; the coordinator and a stranger's institution cannot unlock", async () => {
    const id = await pupil("H2");
    session.user = COLLECTOR;
    expect(await unlockAction("enrolment", "fee_lines", id)).toEqual({ ok: true });
    expect(await unlockAction("enrolment", "discounts", id)).toEqual({ ok: true });
    const rows = await db().select().from(unlockEvent).where(eq(unlockEvent.recordId, id));
    expect(rows.map((r) => r.section).sort()).toEqual(["discounts", "fee_lines"]);
    expect(rows.every((r) => r.record === "enrolment" && r.actorUserId === ADMIN_ID)).toBe(true);
    for (const who of [as("academic_coordinator", [RLC]), as("accountant", [RZG])]) {
      session.user = who;
      expect(await unlockAction("enrolment", "fee_lines", id)).toMatchObject({ ok: false });
    }
    expect(await db().select().from(unlockEvent).where(eq(unlockEvent.recordId, id))).toHaveLength(2);
    // outside scope the page itself is a 404: the read gives nothing
    expect(await studentFees(as("academic_coordinator", [RLC]), id, TODAY)).toBeNull();
    expect(await studentFees(as("accountant", [RZG]), id, TODAY)).toBeNull();
  });
});
