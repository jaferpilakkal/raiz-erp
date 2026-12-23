import "./setup";
import { rolesFor } from "./users";
import type { Role } from "@/lib/authz";
import { and, asc, eq, inArray, notInArray, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { AuthUser } from "@/lib/authz";
import type { SessionUser } from "@/lib/auth";
import { db } from "@/lib/db/client";
import { noteLines } from "@/lib/db/collection";
import { divisionScreen } from "@/lib/db/divisions";
import {
  discount,
  division,
  document,
  enrolment,
  feeChangeNote,
  feePlan,
  feePlanLine,
  feeType,
  feeTypeAmount,
  grade,
  institution,
  payment,
  termEntry,
  unlockEvent,
} from "@/lib/db/schema";
import type { CardSnapshot } from "@/lib/documents/cards";
import type { LetterSnapshot } from "@/lib/documents/letter";
import { withActor } from "@/lib/db/with-actor";
import { collectInput, discountInput } from "@/lib/validators/collection";
import { feesInput } from "@/lib/validators/fees";
import { approveApplication } from "@/lib/workflows/approve";
import type { CorrectPreview } from "@/lib/workflows/correct";
import { allocateDivision } from "@/lib/workflows/divisions";
import { saveOfficerDiscount } from "@/lib/workflows/fees";
import { collectPayment } from "@/lib/workflows/collection/collect";
import { saveDiscount, saveFeeLines } from "@/lib/workflows/collection/fees";
import { feeLinesInput } from "@/lib/validators/collection";
import { saveFees } from "@/lib/workflows/fees";
import { rejectApplication, setSiblingVerdict } from "@/lib/workflows/review";
import { changeStatus } from "@/lib/workflows/students";
import { code, fixtures, gradeId, OFFICER, RLC, row, RZG, view, waiterFor, YEAR, dropDivisions } from "./forms";
import { clearNumbers } from "./money";
import { ten } from "@/tests/factories";

// Owner decision, 23 Nov 2026 ("Option A", ADR-023): grade, admission type and date corrected after approval behind
// "Officer confirms"' switch on screen 5. The real server actions, with only the session and Next's cache stubbed.
const session = vi.hoisted(() => ({ user: null as unknown }));
vi.mock("@/lib/auth", () => ({ requireUser: async () => session.user }));
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));
const { correctAction } = await import("@/lib/actions/review");
const { unlockAction } = await import("@/lib/actions/unlock");

const TAG = `correct-${Date.now()}`;
const COLLECTOR: AuthUser = {
  id: OFFICER,
  ...rolesFor("admission_officer", [RLC]),
  isActive: true,
  institutionIds: [RLC],
};
const COORD = "cccccccc-cccc-4ccc-8ccc-cccccccccccc"; // Raiz Learning Centre coordinator
const as = (id: string, role: Role, ...institutionIds: string[]) => {
  session.user = {
    id,
    ...rolesFor(role, institutionIds),
    isActive: true,
    institutionIds,
    fullName: "Test",
    email: null,
    employmentId: null,
  } satisfies SessionUser;
};
const officer = () => as(OFFICER, "admission_officer", RLC);
const fd = (o: Record<string, string | number>) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(o)) f.set(k, String(v));
  return f;
};

const f = fixtures(TAG);
const divisions: string[] = [];
const testFeeTypes: string[] = [];
let earlierUnlocks: string[] = [];
const paidFor: string[] = [];
let trn: string | null = null;
let G6: string, G7: string, G8: string, KG1: string;
beforeAll(async () => {
  [G6, G7, G8, KG1] = await Promise.all(["GRADE-6", "GRADE-7", "GRADE-8", "KG-1"].map((g) => gradeId(g)));
  trn = (await db().select({ t: institution.trn }).from(institution).where(eq(institution.id, RLC)))[0]!.t;
  await withActor(OFFICER, "test", (tx) =>
    tx.update(institution).set({ trn: "100000000000003" }).where(eq(institution.id, RLC)),
  ); // fictional: a receipt needs one
  earlierUnlocks = (await db().select({ id: unlockEvent.id }).from(unlockEvent)).map((e) => e.id);
});
afterAll(async () => {
  // unlock events are append-only (a trigger refuses deletes); this file's own fictional ones go, with triggers off
  await db().transaction(async (tx) => {
    await tx.execute(sql`set local session_replication_role = replica`);
    await tx.delete(unlockEvent).where(notInArray(unlockEvent.id, earlierUnlocks));
    if (paidFor.length) {
      await tx.delete(termEntry).where(inArray(termEntry.enrolmentId, paidFor)); // money rows are kept too
      await tx.delete(document).where(inArray(document.enrolmentId, paidFor));
      await tx.delete(payment).where(inArray(payment.enrolmentId, paidFor));
    }
  });
  await withActor(OFFICER, "test", (tx) => tx.update(institution).set({ trn }).where(eq(institution.id, RLC)));
  await f.cleanup();
  await clearNumbers(RLC); // receipts took numbers
  if (testFeeTypes.length) {
    await db().delete(feeTypeAmount).where(inArray(feeTypeAmount.feeTypeId, testFeeTypes));
    await db().delete(feeType).where(inArray(feeType.id, testFeeTypes)); // after the cleanup: no plan line holds them now
  }
  if (divisions.length) await dropDivisions(divisions);
});

async function newDivision(g: string) {
  const [{ programId }] = await db().select({ programId: grade.programId }).from(grade).where(eq(grade.id, g));
  const [d] = await db()
    .insert(division)
    .values({
      institutionId: RLC,
      academicYearId: YEAR,
      programId,
      gradeId: g,
      name: `${TAG}-${divisions.length}`,
      capacity: 25,
    })
    .returning();
  divisions.push(d.id);
  return d;
}

/** A GRADE-7 Raiz Learning Centre new admission, confirmed, `prep`ared on screens 5 and 6, then approved. */
async function approved(prep?: (id: string) => Promise<void>, over: Record<string, unknown> = {}) {
  const id = await f.submit(over);
  await f.confirm(id);
  await prep?.(id);
  const r = await approveApplication(OFFICER, id);
  if (!r.ok) throw new Error(r.error.message);
  return id;
}
const enrolmentOf = async (id: string) =>
  (await db().select().from(enrolment).where(eq(enrolment.applicationId, id)))[0];
const versions = async (enrolmentId: string, kind: "admission_letter" | "id_card") =>
  db()
    .select()
    .from(document)
    .where(and(eq(document.enrolmentId, enrolmentId), eq(document.kind, kind)))
    .orderBy(asc(document.version));
const printed = (d: { snapshot: unknown }, label: string) =>
  (d.snapshot as LetterSnapshot).sections.flatMap((s) => s.rows).find((r) => r.label === label)?.value;
const fees = async (id: string) => (await view(id)).result!;
const line = async (id: string, label: string) => (await fees(id)).lines.find((l) => l.label === label);

/** Screen 5's form after approval: the record as it stands, with `over` typed in. */
const form = async (id: string, over: Record<string, string> = {}) => {
  const a = await row(id);
  return {
    version: a.version,
    gradeId: a.gradeId,
    admissionType: a.admissionType,
    admissionDate: a.admissionDate!,
    ...over,
  };
};
/** Save, read the new fees it answers with, tick "I have checked the new fees" and save again. */
async function correct(id: string, over: Record<string, string>) {
  officer();
  const first = await correctAction(id, fd(await form(id, over)));
  expect(code(first)).toBe("check_fees");
  const preview = (first as { error: { preview: CorrectPreview } }).error.preview;
  const second = await correctAction(id, fd({ ...(await form(id, over)), checked: "on", fees: preview.fees }));
  return { preview, second };
}

/** Everything a refused correction must leave as it was. */
async function state(id: string) {
  const e = await enrolmentOf(id);
  const a = await row(id);
  const [p] = await db().select().from(feePlan).where(eq(feePlan.id, e.feePlanId));
  const lines = await db().select().from(feePlanLine).where(eq(feePlanLine.feePlanId, e.feePlanId));
  const docs = await db().select({ id: document.id }).from(document).where(eq(document.enrolmentId, e.id));
  return { a, e, p, lines: lines.map((l) => l.amount).sort(), docs: docs.length };
}

describe("a grade corrected after approval (Option A)", () => {
  it("re-prices to the sheet's figures for the new grade, keeps the discounts and one-off lines; letter v2", async () => {
    const id = await approved(async (id) => {
      expect(
        code(await setSiblingVerdict(OFFICER, id, { verdict: "verified", siblingAdmissionNo: await f.elder() })),
      ).toBe("ok");
      const v = await view(id);
      const shown = Object.fromEntries(v.lines.map((l) => [l.key, String(l.amount)]));
      const version = String(v.plan?.version ?? 0);
      // tuition set by hand, and a one-off line
      const amount = { ...shown, tuition: "6000" };
      expect(code(await saveFees(OFFICER, id, feesInput.parse({ version, amount, shown })))).toBe("ok");
      const after = String((await view(id)).plan!.version);
      const add = { version: after, addType: "one_off", addLabel: "School trip", addAmount: "150" };
      expect(code(await saveFees(OFFICER, id, feesInput.parse(add)))).toBe("ok");
    });
    const e = await enrolmentOf(id);
    const before = await state(id);
    const oldYear = (await fees(id)).totals.year;

    const { preview, second } = await correct(id, { gradeId: G6 });
    // the preview: the sheet's tuition replaces the one set by hand; the totals before and after
    expect(preview.lines.find((l) => l.key === "tuition")).toMatchObject({ before: 5400, after: 5850, byHand: true });
    expect(preview.yearly.at(-1)).toMatchObject({ when: "Year", before: oldYear });
    expect(preview.division).toBeNull();
    expect(second).toEqual({ ok: true });

    // G1–6 new + sibling (data-model §7): 5,850 in 1,755 · 2,340 · 1,755
    const plan = await fees(id);
    expect(plan.tuition).toMatchObject({ annual: 6500, net: 5850, terms: [1755, 2340, 1755] });
    expect((await line(id, "Books & activity fee"))?.amount).toBe(550);
    expect((await line(id, "Registration fee"))?.amount).toBe(200);
    expect((await line(id, "School trip"))?.amount).toBe(150);
    const kept = await db().select().from(discount).where(eq(discount.feePlanId, e.feePlanId));
    expect(kept.map((d) => d.kind)).toEqual(["sibling"]);
    expect(preview.yearly.at(-1)!.after).toBe(plan.totals.year);

    const [g6] = await db().select().from(grade).where(eq(grade.id, G6));
    expect(await row(id)).toMatchObject({ gradeId: G6, programId: g6.programId });
    expect(await enrolmentOf(id)).toMatchObject({ gradeId: G6, programId: g6.programId, status: "approved" });
    const [p] = await db().select().from(feePlan).where(eq(feePlan.id, e.feePlanId));
    expect(p).toMatchObject({ gradeId: G6, version: before.p.version + 1 });
    const letters = await versions(e.id, "admission_letter");
    expect(letters.map((d) => [d.version, d.reason])).toEqual([
      [1, "approval"],
      [2, "change"],
    ]);
    expect(printed(letters[1], "Admitted class")).toBe("GRADE-6");
  });

  it("new admission → re-registration waives registration: G7 re-reg + sibling + Staff child 5% + AED 100 is 5,255", async () => {
    const id = await approved(async (id) => {
      expect(
        code(await setSiblingVerdict(OFFICER, id, { verdict: "verified", siblingAdmissionNo: await f.elder() })),
      ).toBe("ok");
      const version = (await view(id)).plan?.version ?? 0;
      const staff = { version, name: "Staff child", percent: 5, flat: 100 };
      expect(code(await saveOfficerDiscount(OFFICER, id, staff))).toBe("ok");
    });
    const { preview, second } = await correct(id, { admissionType: "re_registration" });
    expect(preview.lines.find((l) => l.key !== "tuition")).toMatchObject({ label: "Registration fee", after: 0 });
    expect(second).toEqual({ ok: true });
    expect(await line(id, "Registration fee")).toMatchObject({ amount: 0, standardAmount: 0 });
    expect((await fees(id)).tuition).toMatchObject({ annual: 6300, net: 5255, terms: [1577, 2102, 1576] });
    const e = await enrolmentOf(id);
    expect(e.admissionType).toBe("re_registration");
    expect((await db().select().from(discount).where(eq(discount.feePlanId, e.feePlanId))).length).toBe(2);
    expect((await versions(e.id, "admission_letter")).map((d) => d.version)).toEqual([1, 2]);
  });

  it("the admission date alone changes no fee line and needs no tick; the letter gets one new version", async () => {
    const id = await approved();
    const before = await state(id);
    officer();
    expect(await correctAction(id, fd(await form(id, { admissionDate: "2026-12-01" })))).toEqual({ ok: true });
    const after = await state(id);
    expect(after.p.version).toBe(before.p.version);
    expect(after.lines).toEqual(before.lines);
    expect(after.a.admissionDate).toBe("2026-12-01");
    expect(after.e.admissionDate).toBe("2026-12-01");
    const letters = await versions(before.e.id, "admission_letter");
    expect(letters.map((d) => d.version)).toEqual([1, 2]);
    expect(printed(letters[1], "Date of admission")).toBe("01-12-2026");
    // saving the same record again changes nothing
    expect(await correctAction(id, fd(await form(id)))).toEqual({ ok: true });
    expect((await versions(before.e.id, "admission_letter")).length).toBe(2);
  });

  it("an Enrolled student's grade correction gives up the division; re-allocation gives new card versions", async () => {
    const d7 = await newDivision(G7);
    const d8 = await newDivision(G8);
    const id = await approved();
    const e = await enrolmentOf(id);
    expect(code(await allocateDivision(COORD, { divisionId: d7.id, enrolment: [e.id] }))).toBe("ok");
    const coord = { id: COORD, ...rolesFor("academic_coordinator", [RLC]), isActive: true, institutionIds: [RLC] };

    // a type-only correction keeps the division
    expect(code((await correct(id, { admissionType: "re_registration" })).second)).toBe("ok");
    expect(await enrolmentOf(id)).toMatchObject({ status: "enrolled", divisionId: d7.id });

    const { preview, second } = await correct(id, { gradeId: G8 });
    expect(preview.division).toBe(d7.name);
    expect(second).toMatchObject({ ok: true, message: expect.stringContaining("no division yet") });
    expect(await enrolmentOf(id)).toMatchObject({
      status: "approved",
      divisionId: null,
      allocatedAt: null,
      gradeId: G8,
    });
    expect((await versions(e.id, "id_card")).map((v) => v.version)).toEqual([1]); // kept as printed
    const queue = (await divisionScreen(coord, { institutionId: RLC, gradeId: G8 })).queue.map((q) => q.id);
    expect(queue).toContain(e.id);

    // the old grade's division refuses them; the new grade's takes them, with the cards' next versions
    expect(code(await allocateDivision(COORD, { divisionId: d7.id, enrolment: [e.id] }))).toBe("wrong_grade");
    expect(code(await allocateDivision(COORD, { divisionId: d8.id, enrolment: [e.id] }))).toBe("ok");
    const cards = await versions(e.id, "id_card");
    expect(cards.map((v) => v.version)).toEqual([1, 2]);
    const row8 = (c: (typeof cards)[number]) =>
      (c.snapshot as CardSnapshot).rows.find((r) => r.label === "Grade · division")?.value;
    expect(row8(cards[0])).toBe(`GRADE-7 · ${d7.name}`);
    expect(row8(cards[1])).toBe(`GRADE-8 · ${d8.name}`);
  });
});

describe("a correction keeps the ticks (plan M13, decision 11)", () => {
  const ALL = ten(1023); // the ten billed months
  const DEC = ten(1 << 6);
  /** An approved transport pupil whose December transport the accountant unticked by hand. */
  async function withDecemberOff() {
    const id = await approved(undefined, { transportOptIn: "yes" });
    const e = await enrolmentOf(id);
    const rows = await db().select().from(feePlanLine).where(eq(feePlanLine.feePlanId, e.feePlanId));
    const t = rows.find((r) => r.kind === "transport")!;
    // as Transportation's "Skip months" writes it: F2 no longer changes transport (stage 3, DR-68)
    await withActor(OFFICER, "test", (tx) =>
      tx
        .update(feePlanLine)
        .set({ monthMask: ALL & ~DEC, skippedMask: DEC })
        .where(eq(feePlanLine.id, t.id)),
    );
    return { id, e };
  }
  const transport = async (feePlanId: string) =>
    (await db().select().from(feePlanLine).where(eq(feePlanLine.feePlanId, feePlanId))).find(
      (r) => r.kind === "transport",
    )!;

  it("a one-off fee added on F2 and removed with ✕ survives a grade correction, still restorable (Codex on #68)", async () => {
    const id = await approved();
    const e = await enrolmentOf(id);
    const planVersion = async () => (await db().select().from(feePlan).where(eq(feePlan.id, e.feePlanId)))[0]!.version;
    const save = async (over: Record<string, unknown>) =>
      saveFeeLines(
        COLLECTOR,
        feeLinesInput.parse({ enrolmentId: e.id, version: await planVersion(), ...over }),
        "2027-04-01",
      );
    expect(
      await save({ add: { type: "particular", label: "School trip", basis: "one_time", amount: 150 } }),
    ).toMatchObject({
      ok: true,
    });
    const trip = async () =>
      (await db().select().from(feePlanLine).where(eq(feePlanLine.feePlanId, e.feePlanId))).find(
        (r) => r.label === "School trip",
      );
    expect(await save({ rows: [{ id: (await trip())!.id, removed: true }] })).toMatchObject({ ok: true });
    expect(code((await correct(id, { gradeId: G6 })).second)).toBe("ok");
    const after = await trip();
    expect([after?.isRemoved, after?.amount, after?.chargeBasis]).toEqual([true, 150, "one_time"]);
    expect(await line(id, "School trip")).toBeUndefined(); // still charges nothing
  });

  it("a grade correction keeps the hand-unticked December transport, re-pricing the rest", async () => {
    const { id, e } = await withDecemberOff();
    expect(code((await correct(id, { gradeId: G6 })).second)).toBe("ok");
    expect((await transport(e.feePlanId)).monthMask).toBe(ALL & ~DEC);
    expect((await line(id, "Transportation fee"))?.months).toBe(ALL & ~DEC);
    expect((await line(id, "Tuition fee"))?.amount).toBe(6500);
  });

  it("a date correction from 1 April to 1 September unticks Apr-Aug and keeps the December untick", async () => {
    const { id, e } = await withDecemberOff();
    const april = "2027-04-01";
    officer();
    expect(await correctAction(id, fd(await form(id, { admissionDate: april })))).toEqual({ ok: true });
    // April join: nothing moved, and December is still known as skipped from this area
    expect(await transport(e.feePlanId)).toMatchObject({ monthMask: ALL & ~DEC, skippedMask: DEC });
    const before = (await fees(id)).totals.year;
    const { preview, second } = await correct(id, { admissionDate: "2027-09-01" });
    expect(second).toEqual({ ok: true });
    expect(preview.yearly.at(-1)).toMatchObject({ when: "Year", before });
    const t = await transport(e.feePlanId);
    expect(t.monthMask).toBe(ten(0b1110111000)); // Apr-Jun off (Jul, Aug are not billed), December off, the rest on
    expect(preview.yearly.at(-1)!.after).toBe((await fees(id)).totals.year);
    expect(preview.yearly.at(-1)!.after).toBeLessThan(before);
  });
});

describe("a line only the corrected grade has (plan M13, decision 11)", () => {
  it("starts from the join: a November admission pays 5 months of a new monthly fee and a new one-time fee in Term 2", async () => {
    // GRADE-6-only fee types, fictional, created for this test; removed in afterAll once the plans are gone
    await withActor(OFFICER, "test", async (tx) => {
      const mk = async (name: string, chargeBasis: "monthly" | "one_time", amount: number) => {
        const [t] = await tx
          .insert(feeType)
          .values({
            institutionId: RLC,
            academicYearId: YEAR,
            name,
            chargeBasis,
            term: chargeBasis === "one_time" ? 1 : null,
            appliesTo: "all_in_grade",
            sortOrder: 90,
          })
          .returning();
        testFeeTypes.push(t.id);
        await tx.insert(feeTypeAmount).values({ feeTypeId: t.id, gradeId: G6, amount });
      };
      await mk(`Club ${TAG}`, "monthly", 100);
      await mk(`Kit ${TAG}`, "one_time", 80);
    });
    const id = await approved();
    expect(code((await correct(id, { admissionDate: "2027-11-15" })).second)).toBe("ok"); // join Nov, Term 2
    expect(await line(id, `Club ${TAG} fee`)).toBeUndefined(); // GRADE-7 has neither
    expect(code((await correct(id, { gradeId: G6 })).second)).toBe("ok");
    expect(await line(id, `Club ${TAG} fee`)).toMatchObject({ months: ten(0b1111100000), annual: 500 });
    expect(await line(id, `Kit ${TAG} fee`)).toMatchObject({ term: 2, annual: 80 });
  });
});

describe("what a correction leaves on F2's activity (stage 1, PR 8; DR-26)", () => {
  const notesOf = (enrolmentId: string) =>
    db().select().from(feeChangeNote).where(eq(feeChangeNote.enrolmentId, enrolmentId));

  it("before a payment it needs no reason, and what moved is written there", async () => {
    const id = await approved();
    const before = await state(id);
    const { preview, second } = await correct(id, { gradeId: G6 });
    expect([preview.reason, second]).toEqual([false, { ok: true }]);
    const notes = await notesOf(before.e.id);
    expect(notes).toMatchObject([{ feePlanVersion: before.p.version + 1, note: null, createdBy: OFFICER }]);
    expect(noteLines(notes[0]!)).toMatchObject({ title: "Corrected grade" });
    expect(notes[0]!.summary).toMatch(/ · Term 1 [\d,]+ → [\d,]+/);
  });

  it("once payments have started the new fees are saved only with a reason, which is written there", async () => {
    const id = await approved();
    const e = await enrolmentOf(id);
    paidFor.push(e.id);
    const received = { mode: "pos", reference: "POS-1", receivedOn: "2027-04-10" };
    const paid = collectInput.parse({ enrolmentId: e.id, amount: 1000, ...received });
    const now = new Date("2027-04-10T10:00:00+04:00");
    expect(await collectPayment(COLLECTOR, paid, "2027-04-10", now)).toMatchObject({ ok: true });

    const before = await state(id);
    const over = { gradeId: G6, admissionType: "re_registration" };
    const { preview, second } = await correct(id, over);
    expect(preview.reason).toBe(true);
    const message = "Give a reason: payments have started.";
    expect(second).toMatchObject({
      ok: false,
      error: { code: "reason_needed", fields: { reason: message }, preview: { fees: preview.fees, reason: true } },
    });
    expect(await state(id)).toEqual(before);
    expect(await notesOf(e.id)).toEqual([]);

    const reason = "Placed in Grade 6 after the test";
    const saved = { ...(await form(id, over)), checked: "on", fees: preview.fees, reason };
    expect(await correctAction(id, fd(saved))).toEqual({ ok: true });
    const [note] = await notesOf(e.id);
    expect(note).toMatchObject({ feePlanVersion: before.p.version + 1, note: reason });
    const shown = noteLines(note!);
    expect(shown.title).toBe("Corrected grade, admission type");
    expect(shown.notes).toContain(`reason: ${reason}`);
  });
});

describe("refused, writing nothing", () => {
  it("a coordinator, another institution's officer, another institution's grade, a stale version, the number", async () => {
    const id = await approved();
    const before = await state(id);
    const g6 = await form(id, { gradeId: G6 });

    as(COORD, "academic_coordinator", RLC);
    expect(code(await correctAction(id, fd(g6)))).toBe("not_found");
    expect(code(await unlockAction("application", "correct", id))).toBe("not_found");
    as(OFFICER, "admission_officer", RZG);
    expect(code(await correctAction(id, fd(g6)))).toBe("not_found");
    officer();
    expect(code(await correctAction(id, fd(await form(id, { gradeId: KG1 }))))).toBe("invalid");
    expect(code(await correctAction(id, fd({ ...g6, version: before.a.version - 1 })))).toBe("stale");
    expect(code(await correctAction(id, fd({ ...(await form(id)), admissionNo: "RLC-0001" })))).toBe("invalid");
    // without the tick, or ticked without the fees shown, or ticked for other fees
    expect(code(await correctAction(id, fd(g6)))).toBe("check_fees");
    expect(code(await correctAction(id, fd({ ...g6, checked: "on" })))).toBe("check_fees");
    expect(code(await correctAction(id, fd({ ...g6, checked: "on", fees: "[]" })))).toBe("check_fees");
    expect(await state(id)).toEqual(before);

    // the officer's own switch is recorded as the section "correct"
    expect(await unlockAction("application", "correct", id)).toEqual({ ok: true });
  });

  it("a rejected form and a withdrawn enrolment stay closed", async () => {
    const rejected = await f.submit();
    await f.confirm(rejected);
    expect(code(await rejectApplication(OFFICER, rejected, { reason: "Fictional reason" }))).toBe("ok");
    officer();
    const r0 = await row(rejected);
    expect(code(await correctAction(rejected, fd(await form(rejected, { gradeId: G6 }))))).toBe("closed");
    expect(await row(rejected)).toEqual(r0);

    const id = await approved();
    const e = await enrolmentOf(id);
    const withdraw = { id: e.id, version: e.version, status: "withdrawn" as const, effectiveDate: "2026-12-01" };
    expect(code(await changeStatus(OFFICER, { ...withdraw, reason: "Fictional move" }))).toBe("ok");
    const before = await state(id);
    expect(code(await correctAction(id, fd(await form(id, { admissionDate: "2026-12-02" }))))).toBe("closed");
    expect(await state(id)).toEqual(before);
  });
});

describe("lock order with a payment (Codex on #63)", () => {
  it("an F2 save waits on the enrolment before it touches the plan, so it cannot deadlock with collect", async () => {
    const id = await approved();
    const e = await enrolmentOf(id);
    const [{ version }] = await db()
      .select({ version: feePlan.version })
      .from(feePlan)
      .where(eq(feePlan.id, e.feePlanId));
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    let held!: () => void;
    const holding = new Promise<void>((r) => (held = r));
    // collectPayment's order: the enrolment row, then the fee plan row
    const payment = withActor(OFFICER, "test", async (tx) => {
      await tx.execute(sql`select id from enrolment where id = ${e.id} for update`);
      held();
      await gate;
      await tx.execute(sql`select id from fee_plan where id = ${e.feePlanId} for update`);
    });
    await holding;
    const saving = saveDiscount(
      COLLECTOR,
      discountInput.parse({ enrolmentId: e.id, version, name: "Staff child", percent: 5, flat: 0 }),
    );
    try {
      expect(await waiterFor(sql`locktype = 'transactionid'`)).not.toBeNull();
      // waiting on the enrolment, the save holds no lock on the plan yet
      const free = await db().execute(sql`select id from fee_plan where id = ${e.feePlanId} for update skip locked`);
      expect(free.length).toBe(1);
    } finally {
      release();
    }
    await payment;
    expect(await saving).toMatchObject({ ok: true });
  });
});
