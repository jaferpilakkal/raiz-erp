import "./setup";
import { and, eq, inArray } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db/client";
import { discount, feePlan, feePlanLine, feeType, feeTypeAmount } from "@/lib/db/schema";
import { withActor } from "@/lib/db/with-actor";
import { feesInput } from "@/lib/validators/fees";
import { approveApplication } from "@/lib/workflows/approve";
import { saveFees, saveOfficerDiscount } from "@/lib/workflows/fees";
import { pgError } from "@/lib/workflows/form";
import { confirmApplication, rejectApplication, setSiblingVerdict } from "@/lib/workflows/review";
import { code, fixtures, gradeId, OFFICER, RLC, RZG, row, view, YEAR } from "./forms";
import { ten } from "@/tests/factories";

const TAG = `m5fees-${Date.now()}`;
const f = fixtures(TAG);
const testFeeTypes: string[] = [];
let g7: string, uniform: string, books: string, rzgUniform: string;

const typeId = async (inst: string, name: string) =>
  (
    await db()
      .select()
      .from(feeType)
      .where(and(eq(feeType.institutionId, inst), eq(feeType.name, name)))
  )[0].id;
beforeAll(async () => {
  g7 = await gradeId("GRADE-7");
  [uniform, books, rzgUniform] = [
    await typeId(RLC, "Uniform"),
    await typeId(RLC, "Books & activity"),
    await typeId(RZG, "Uniform"),
  ];
});
afterAll(async () => {
  await f.cleanup();
  if (testFeeTypes.length) {
    await db().delete(feeTypeAmount).where(inArray(feeTypeAmount.feeTypeId, testFeeTypes));
    await db().delete(feeType).where(inArray(feeType.id, testFeeTypes));
  }
});

const staffChild = { name: "Staff child", percent: 5, flat: 100 };
const version = async (id: string) => (await view(id)).plan?.version ?? 0;
const discountOf = async (id: string, d: { name: string | null; percent: number; flat: number }) =>
  saveOfficerDiscount(OFFICER, id, { version: await version(id), ...d });
/** Screen 6's fee form as the officer submits it: every shown amount, with the given ones typed over. */
async function setAmounts(id: string, typed: Record<string, number>, extra: Record<string, unknown> = {}) {
  const v = await view(id);
  const shown = Object.fromEntries(v.lines.map((l) => [l.key, String(l.amount)]));
  const amount = { ...shown, ...Object.fromEntries(Object.entries(typed).map(([k, n]) => [k, String(n)])) };
  return saveFees(OFFICER, id, feesInput.parse({ version: String(v.plan?.version ?? 0), amount, shown, ...extra }));
}
const amountOf = async (id: string, key: string) => (await view(id)).result!.lines.find((l) => l.key === key)?.amount;
const setStructureUniform = (amount: number) =>
  withActor(OFFICER, "test", (tx) =>
    tx
      .update(feeTypeAmount)
      .set({ amount })
      .where(and(eq(feeTypeAmount.feeTypeId, uniform), eq(feeTypeAmount.gradeId, g7))),
  );

describe("goldens: new / re-registration × sibling × officer discount, GRADE-7 at Raiz Learning Centre", () => {
  // FEE QUOTATIONS: registration 200 (new only), books 600, uniform 350, tuition 6,800 new / 6,300 re-registration.
  // Discounts per requirements §4.6: percents add, then the flat amount, then 30/40/30 with term 3 the remainder.
  const cases = [
    ["new", false, false, 6800, [2040, 2720, 2040], 7950],
    ["new", true, false, 6120, [1836, 2448, 1836], 7270],
    ["new", false, true, 6360, [1908, 2544, 1908], 7510],
    ["new", true, true, 5680, [1704, 2272, 1704], 6830],
    ["re_registration", false, false, 6300, [1890, 2520, 1890], 7250],
    ["re_registration", true, false, 5670, [1701, 2268, 1701], 6620],
    ["re_registration", false, true, 5885, [1766, 2354, 1765], 6835],
    ["re_registration", true, true, 5255, [1577, 2102, 1576], 6205],
  ] as const;
  for (const [type, sib, off, net, terms, year] of cases)
    it(`${type}${sib ? " + sibling 10%" : ""}${off ? " + Staff child 5% + AED 100" : ""}: tuition ${net}, year ${year}`, async () => {
      const id = await f.submit({ admissionType: type, siblingClaimed: sib ? "yes" : "no" });
      await f.confirm(id);
      if (sib)
        expect(
          code(await setSiblingVerdict(OFFICER, id, { verdict: "verified", siblingAdmissionNo: await f.elder() })),
        ).toBe("ok");
      if (off) expect(code(await discountOf(id, staffChild))).toBe("ok");
      const check = async () => {
        const { result } = await view(id);
        expect(result!.tuition.net).toBe(net);
        expect(result!.tuition.terms).toEqual(terms);
        expect(result!.totals.year).toBe(year);
        expect(result!.letter.filter((l) => l.label.endsWith(" discount")).map((l) => [l.label, l.value])).toEqual([
          ...(sib ? [["Sibling discount", "10% on tuition fee"]] : []),
          ...(off ? [["Staff child discount", "5% + AED 100 on tuition fee"]] : []),
        ]);
      };
      await check();
      expect(code(await approveApplication(OFFICER, id))).toBe("ok");
      expect((await view(id)).plan!.frozenAt).not.toBeNull();
      await check(); // the frozen plan gives the same figures
    });

  it("KG-1 at Raiz Global: new 6,900, re-registration 6,700 (tuition 6,000 both, requirements §6 Q12 default)", async () => {
    const kg = {
      institutionId: RZG,
      programId: "44444444-4444-4444-8444-444444444444",
      gradeId: await gradeId("KG-1"),
    };
    const [n, r] = [await f.submit(kg), await f.submit({ ...kg, admissionType: "re_registration" })];
    expect((await view(n)).result!.totals.year).toBe(6900);
    expect((await view(r)).result!.totals.year).toBe(6700);
  });

  it("Aisha (wireframe screen 6): uniform 0, a selected fee type added, Baniyas, sibling + Staff child = 9,655", async () => {
    // the wireframe's "Robotics club" is a made-up example fee type: created for this test only, never seeded
    const [robotics] = await withActor(OFFICER, "test", (tx) =>
      tx
        .insert(feeType)
        .values({
          institutionId: RLC,
          academicYearId: YEAR,
          name: `Robotics club ${TAG}`,
          chargeBasis: "monthly",
          appliesTo: "selected",
          sortOrder: 9,
        })
        .returning(),
    );
    testFeeTypes.push(robotics.id);
    await withActor(OFFICER, "test", (tx) =>
      tx.insert(feeTypeAmount).values({ feeTypeId: robotics.id, gradeId: g7, amount: 50 }),
    );
    const id = await f.submit({ admissionType: "re_registration", transportOptIn: "yes", siblingClaimed: "yes" });
    await f.confirm(id);
    expect(
      code(await setSiblingVerdict(OFFICER, id, { verdict: "verified", siblingAdmissionNo: await f.elder() })),
    ).toBe("ok");
    expect(code(await discountOf(id, staffChild))).toBe("ok");
    expect((await view(id)).addable.map((t) => t.key)).toEqual([robotics.id]);

    expect(code(await setAmounts(id, { [uniform]: 0 }, { addType: robotics.id }))).toBe("ok");
    let v = await view(id);
    expect(v.result!.totals.year).toBe(9655);
    expect(v.result!.yearly.map((y) => y.total)).toEqual([600, 2717, 3622, 2716, 9655]);
    expect(v.result!.lines.find((l) => l.key === uniform)).toMatchObject({ amount: 0, standardAmount: 350 });
    expect(v.addable).toEqual([]);
    // a crafted second add of the same fee type is a typed refusal, not a unique-index error
    expect(code(await setAmounts(id, {}, { addType: robotics.id }))).toBe("invalid");

    // a one-off line, then ✕ on it
    expect(code(await setAmounts(id, {}, { addType: "one_off", addLabel: "Field trip", addAmount: "90" }))).toBe("ok");
    v = await view(id);
    expect(v.result!.totals.year).toBe(9745);
    const trip = v.lines.find((l) => l.kind === "adhoc")!;
    expect(code(await setAmounts(id, {}, { remove: { [trip.key]: "on" } }))).toBe("ok");
    expect((await view(id)).result!.totals.year).toBe(9655);

    expect(code(await approveApplication(OFFICER, id))).toBe("ok");
    v = await view(id);
    expect(v.result!.totals.year).toBe(9655);
    expect(v.result!.letter.map((l) => l.label)).toContain(`Robotics club ${TAG} fee / year`);
  });
});

describe("+ Add fee's months or term (owner, 7 Dec 2026, ADR-038)", () => {
  it("an added fee keeps the fee type's own months or term, or the ones chosen; the read keeps them within the join", async () => {
    const SEP_MAR = ten(0b1111111000);
    const JAN_MAR = ten(0b1110000000);
    const [club, exam] = await withActor(OFFICER, "test", (tx) =>
      tx
        .insert(feeType)
        .values([
          {
            institutionId: RLC,
            academicYearId: YEAR,
            name: `Chess club ${TAG}`,
            chargeBasis: "monthly" as const,
            appliesTo: "selected" as const,
            monthMask: SEP_MAR,
            sortOrder: 10,
          },
          {
            institutionId: RLC,
            academicYearId: YEAR,
            name: `Exam ${TAG}`,
            chargeBasis: "one_time" as const,
            appliesTo: "selected" as const,
            term: 2,
            sortOrder: 11,
          },
        ])
        .returning(),
    );
    testFeeTypes.push(club.id, exam.id);
    await withActor(OFFICER, "test", (tx) =>
      tx.insert(feeTypeAmount).values([
        { feeTypeId: club.id, gradeId: g7, amount: 30 },
        { feeTypeId: exam.id, gradeId: g7, amount: 70 },
      ]),
    );
    const id = await f.submit({ admissionType: "new" });
    const no = await f.confirm(id);
    // joining on 16 Nov 2027, within the seed year (April 2027 to March 2028): November to March, Term 2
    const a = await row(id);
    const joined = { version: a.version, gradeId: a.gradeId, admissionType: a.admissionType, admissionNo: no };
    expect(code(await confirmApplication(OFFICER, id, { ...joined, admissionDate: "2027-11-16" }, "unlock"))).toBe(
      "ok",
    );
    const rowWhere = async (pick: (r: Awaited<ReturnType<typeof view>>["rows"][number]) => boolean) =>
      (await view(id)).rows.find(pick)!;
    const line = async (key: string) => (await view(id)).result!.lines.find((l) => l.key === key)!;

    // the fee type's own: Sep–Mar, Term 2
    expect(code(await setAmounts(id, {}, { addType: club.id }))).toBe("ok");
    expect(await rowWhere((r) => r.feeTypeId === club.id)).toMatchObject({ monthMask: SEP_MAR, term: null });
    expect((await line(club.id)).months & ~SEP_MAR).toBe(0);
    expect(code(await setAmounts(id, {}, { addType: exam.id, addTerm: "3" }))).toBe("ok");
    expect(await rowWhere((r) => r.feeTypeId === exam.id)).toMatchObject({ term: 3 });
    expect((await line(exam.id)).term).toBe(3);

    // a one-off monthly fee with the months chosen, a one-time one with its term
    expect(
      code(
        await setAmounts(
          id,
          {},
          { addType: "one_off", addLabel: "Swim", addBasis: "monthly", addAmount: "20", addMonths: String(JAN_MAR) },
        ),
      ),
    ).toBe("ok");
    const swim = await rowWhere((r) => r.label === "Swim");
    expect(swim).toMatchObject({ monthMask: JAN_MAR, term: null });
    expect((await line(swim.id)).months).toBe(JAN_MAR); // within any join before January
    expect(
      code(await setAmounts(id, {}, { addType: "one_off", addLabel: "Trip", addAmount: "45", addTerm: "2" })),
    ).toBe("ok");
    expect(await rowWhere((r) => r.label === "Trip")).toMatchObject({ term: 2 });

    // approval freezes each added line combined with the join
    const NOV_MAR = ten(0b1111100000);
    expect(code(await approveApplication(OFFICER, id))).toBe("ok");
    expect(await rowWhere((r) => r.feeTypeId === club.id)).toMatchObject({ monthMask: SEP_MAR & NOV_MAR });
    expect(await rowWhere((r) => r.feeTypeId === exam.id)).toMatchObject({ term: 3 });
    expect(await rowWhere((r) => r.label === "Swim")).toMatchObject({ monthMask: JAN_MAR });
    expect(await rowWhere((r) => r.label === "Trip")).toMatchObject({ term: 2 });
    // no month ticked is refused
    expect(() =>
      feesInput.parse({ version: "1", addType: "one_off", addLabel: "X", addAmount: "1", addMonths: "0" }),
    ).toThrow();
  });
});

describe("each student has their own fee plan (requirements §4.5)", () => {
  const snapshot = async (id: string) => {
    const v = await view(id);
    return JSON.stringify({ result: v.result, rows: v.rows, discounts: v.discounts, plan: v.plan });
  };

  it("changing one student's lines and discount leaves another student's plan byte-identical", async () => {
    const [a, b] = [await f.submit(), await f.submit()];
    await f.confirm(a);
    await f.confirm(b);
    expect(code(await setAmounts(b, { [uniform]: 100 }))).toBe("ok"); // b has rows of its own to compare
    const before = await snapshot(b);
    expect(code(await setAmounts(a, { [uniform]: 0, tuition: 6000 }, { remove: { [books]: "on" } }))).toBe("ok");
    expect(code(await discountOf(a, staffChild))).toBe("ok");
    expect(await snapshot(b)).toBe(before);
    expect((await view(a)).result!.totals.year).toBe(200 + 0 + 5600); // registration, uniform 0, books removed, 6,000 − 5% − 100
  });

  it("a structure change reaches unapproved plans except a line changed for that student; approved plans never move", async () => {
    const [a, b, c] = [await f.submit(), await f.submit(), await f.submit()];
    for (const id of [a, b, c]) await f.confirm(id);
    expect(code(await setAmounts(a, { [uniform]: 0 }))).toBe("ok");
    expect(code(await approveApplication(OFFICER, c))).toBe("ok"); // c froze at 350
    try {
      await setStructureUniform(375);
      expect([await amountOf(a, uniform), await amountOf(b, uniform), await amountOf(c, uniform)]).toEqual([
        0, 375, 350,
      ]);
      expect((await view(b)).result!.lines.find((l) => l.key === uniform)?.standardAmount).toBe(375);

      for (const id of [a, b]) expect(code(await approveApplication(OFFICER, id))).toBe("ok");
      const frozen = [await snapshot(a), await snapshot(b), await snapshot(c)];
      await setStructureUniform(400);
      expect([await snapshot(a), await snapshot(b), await snapshot(c)]).toEqual(frozen);
      expect([await amountOf(a, uniform), await amountOf(b, uniform), await amountOf(c, uniform)]).toEqual([
        0, 375, 350,
      ]);
    } finally {
      await setStructureUniform(350);
    }
  });

  it("an untouched line stays the structure's; set back to standard, a changed line follows the structure again", async () => {
    const a = await f.submit();
    await f.confirm(a);
    expect(code(await setAmounts(a, { [uniform]: 0 }))).toBe("ok");
    const planId = (await row(a)).feePlanId!;
    const lines = await db().select().from(feePlanLine).where(eq(feePlanLine.feePlanId, planId));
    expect(lines.map((l) => [l.kind, l.feeTypeId, l.amount, l.isOverridden])).toEqual([["fee_type", uniform, 0, true]]);
    expect(code(await setAmounts(a, { [uniform]: 350 }))).toBe("ok");
    expect(await db().select().from(feePlanLine).where(eq(feePlanLine.feePlanId, planId))).toEqual([]);
  });

  it("✕ removes a line and unticking it gives it back; tuition has no ✕", async () => {
    const a = await f.submit();
    await f.confirm(a);
    expect(code(await setAmounts(a, {}, { remove: { [books]: "on", tuition: "on" } }))).toBe("ok");
    const v = await view(a);
    expect(v.result!.lines.map((l) => l.key)).not.toContain(books);
    expect(v.result!.lines.map((l) => l.key)).toContain("tuition");
    expect(v.lines.find((l) => l.key === books)?.removed).toBe(true);
    expect(code(await setAmounts(a, {}))).toBe("ok"); // the ✕ box unticked
    expect((await view(a)).result!.lines.map((l) => l.key)).toContain(books);
  });

  it("after approval the fee and discount saves are refused `closed` and change nothing (M13 decision 9)", async () => {
    const a = await f.submit();
    await f.confirm(a);
    expect(code(await discountOf(a, staffChild))).toBe("ok");
    expect(code(await approveApplication(OFFICER, a))).toBe("ok");
    const before = await view(a);
    const refused = await setAmounts(a, { [uniform]: 0 });
    expect(refused).toMatchObject({
      ok: false,
      error: { code: "closed", message: "This student is approved. Fees and discounts are kept in Fee collection." },
    });
    expect(code(await discountOf(a, { name: null, percent: 0, flat: 0 }))).toBe("closed");
    const after = await view(a);
    expect(after.plan?.version).toBe(before.plan?.version);
    expect(after.rows).toEqual(before.rows);
    expect(after.discounts).toEqual(before.discounts);
  });

  it("+ Add fee takes only this structure's selected fee types", async () => {
    const a = await f.submit();
    await f.confirm(a);
    for (const t of [books, rzgUniform, crypto.randomUUID()])
      expect(await setAmounts(a, {}, { addType: t })).toMatchObject({ ok: false, error: { code: "invalid" } });
    expect((await row(a)).feePlanId).toBeNull(); // a refusal writes nothing
  });
});

describe("discounts and the lock switch's guards", () => {
  it("the sibling verdict adds and removes the 10% row; the plan row appears with the first change", async () => {
    const a = await f.submit({ siblingClaimed: "yes" });
    await f.confirm(a);
    expect((await row(a)).feePlanId).toBeNull();
    const kinds = async () => (await view(a)).discounts.map((d) => [d.kind, d.percent]);
    expect(
      code(await setSiblingVerdict(OFFICER, a, { verdict: "verified", siblingAdmissionNo: await f.elder() })),
    ).toBe("ok");
    expect(await kinds()).toEqual([["sibling", 10]]);
    expect(
      code(await setSiblingVerdict(OFFICER, a, { verdict: "verified", siblingAdmissionNo: await f.elder() })),
    ).toBe("ok");
    expect(await kinds()).toEqual([["sibling", 10]]);
    expect(code(await setSiblingVerdict(OFFICER, a, { verdict: "not_eligible", siblingAdmissionNo: null }))).toBe("ok");
    expect(await kinds()).toEqual([]);
  });

  it("the officer discount: one row, replaced on save, cleared by an empty save", async () => {
    const a = await f.submit();
    await f.confirm(a);
    expect(code(await discountOf(a, staffChild))).toBe("ok");
    expect(code(await discountOf(a, { name: "Bursary", percent: 0, flat: 250 }))).toBe("ok");
    expect((await view(a)).discounts.map((d) => [d.kind, d.name, d.percent, d.flatAmount])).toEqual([
      ["officer", "Bursary", 0, 250],
    ]);
    expect(code(await discountOf(a, { name: null, percent: 0, flat: 0 }))).toBe("ok");
    expect((await view(a)).discounts).toEqual([]);
  });

  it("before approval the plan is priced from the form: a new grade or type on Details carries over", async () => {
    const a = await f.submit();
    const no = await f.confirm(a);
    expect(code(await setAmounts(a, { [uniform]: 0 }))).toBe("ok");
    const r = await row(a);
    const shown = (await view(a)).plan!.version;
    expect(
      code(
        await confirmApplication(
          OFFICER,
          a,
          {
            version: r.version,
            gradeId: await gradeId("GRADE-9"),
            admissionType: "re_registration",
            admissionNo: no,
            admissionDate: "2026-11-16",
          },
          "unlock",
        ),
      ),
    ).toBe("ok");
    const v = await view(a);
    expect(v.plan).toMatchObject({ gradeId: await gradeId("GRADE-9"), admissionType: "re_registration" });
    // GRADE-9 re-registration: books 650, uniform still the student's own 0, tuition 6,300
    expect(v.result!.totals.year).toBe(650 + 0 + 6300);
    // the plan moved under a Fees tab opened before: a save from that tab is stale
    expect(v.plan!.version).toBe(shown + 1);
    expect(code(await saveOfficerDiscount(OFFICER, a, { version: shown, name: "Late", percent: 5, flat: 0 }))).toBe(
      "stale",
    );
  });

  it("a save against an older version is stale; a rejected form's fees cannot change", async () => {
    const a = await f.submit();
    await f.confirm(a);
    expect(code(await saveOfficerDiscount(OFFICER, a, { version: 0, ...staffChild }))).toBe("ok");
    expect(code(await saveOfficerDiscount(OFFICER, a, { version: 0, name: "Other", percent: 1, flat: 0 }))).toBe(
      "stale",
    );
    expect(code(await setAmounts(a, { [uniform]: 0 }, { version: "1" }))).toBe("stale");
    expect(code(await rejectApplication(OFFICER, a, { reason: "Test" }))).toBe("ok");
    expect(code(await setAmounts(a, { [uniform]: 0 }))).toBe("closed");
    expect(code(await discountOf(a, { name: null, percent: 0, flat: 0 }))).toBe("closed");
  });
});

describe("fee plan constraints (data-model §5)", () => {
  const constraint = (name: string) => (e: unknown) => pgError(e).constraint === name;
  it("tuition cannot be removed; amounts ≥ 0; one tuition line; fee type lines name their type; one sibling row; percent 0–100", async () => {
    const [p] = await db()
      .insert(feePlan)
      .values({ institutionId: RLC, academicYearId: YEAR, gradeId: g7, admissionType: "new" })
      .returning();
    const line = {
      feePlanId: p.id,
      label: "Tuition fee",
      chargeBasis: "termly" as const,
      amount: 6800,
      standardAmount: 6800,
    };
    try {
      await expect(
        db()
          .insert(feePlanLine)
          .values({ ...line, kind: "tuition", isRemoved: true }),
      ).rejects.toSatisfy(constraint("fee_plan_line_tuition_kept"));
      await expect(
        db()
          .insert(feePlanLine)
          .values({ ...line, kind: "tuition", amount: -1 }),
      ).rejects.toSatisfy(constraint("fee_plan_line_amounts"));
      await db()
        .insert(feePlanLine)
        .values({ ...line, kind: "tuition" });
      await expect(
        db()
          .insert(feePlanLine)
          .values({ ...line, kind: "tuition" }),
      ).rejects.toSatisfy(constraint("fee_plan_line_one_per_kind"));
      await expect(
        db()
          .insert(feePlanLine)
          .values({ ...line, kind: "fee_type", chargeBasis: "one_time", term: 1 }),
      ).rejects.toSatisfy(constraint("fee_plan_line_fee_type"));
      await expect(
        db()
          .insert(feePlanLine)
          .values({ ...line, kind: "adhoc", chargeBasis: "termly", standardAmount: null }),
      ).rejects.toSatisfy(constraint("fee_plan_line_termly"));
      const d = { feePlanId: p.id, name: "Sibling", createdBy: OFFICER };
      await db()
        .insert(discount)
        .values({ ...d, kind: "sibling", percent: 10 });
      await expect(
        db()
          .insert(discount)
          .values({ ...d, kind: "sibling", percent: 10 }),
      ).rejects.toSatisfy(constraint("discount_one_sibling"));
      await expect(
        db()
          .insert(discount)
          .values({ ...d, kind: "officer", percent: 101 }),
      ).rejects.toSatisfy(constraint("discount_percent"));
      await expect(
        db()
          .insert(discount)
          .values({ ...d, kind: "officer", flatAmount: -5 }),
      ).rejects.toSatisfy(constraint("discount_flat"));
    } finally {
      await db().delete(feePlan).where(eq(feePlan.id, p.id));
    }
  });

  it("fee types' months and term, a line's month figures (ADR-038)", async () => {
    const t = {
      institutionId: RLC,
      academicYearId: YEAR,
      name: `Check ${TAG}`,
      appliesTo: "selected" as const,
      sortOrder: 99,
    };
    const typeRefused = (
      values: { chargeBasis?: "one_time" | "monthly"; monthMask?: number; term?: number },
      name: string,
    ) =>
      expect(
        db()
          .insert(feeType)
          .values({ ...t, chargeBasis: "monthly" as const, ...values }),
      ).rejects.toSatisfy(constraint(name));
    await typeRefused({ monthMask: -1 }, "fee_type_month_mask");
    await typeRefused({ chargeBasis: "one_time", term: 1, monthMask: 7 }, "fee_type_months_monthly");
    await typeRefused({ chargeBasis: "one_time", term: 4 }, "fee_type_term");
    await typeRefused({ chargeBasis: "one_time" }, "fee_type_term_basis");
    await typeRefused({ term: 2 }, "fee_type_term_basis");

    const [p] = await db()
      .insert(feePlan)
      .values({ institutionId: RLC, academicYearId: YEAR, gradeId: g7, admissionType: "new" })
      .returning();
    const line = {
      feePlanId: p.id,
      kind: "adhoc" as const,
      label: "Swim",
      chargeBasis: "monthly" as const,
      amount: 20,
      standardAmount: null,
    };
    try {
      for (const monthAmounts of [Array(32).fill(null), [-1, ...Array(11).fill(null)]])
        await expect(
          db()
            .insert(feePlanLine)
            .values({ ...line, monthAmounts: monthAmounts as (number | null)[] }),
        ).rejects.toSatisfy(constraint("fee_plan_line_month_amounts"));
      await db()
        .insert(feePlanLine)
        .values({ ...line, monthAmounts: [...Array(5).fill(null), 600, ...Array(6).fill(null)] });
    } finally {
      await db().delete(feePlanLine).where(eq(feePlanLine.feePlanId, p.id));
      await db().delete(feePlan).where(eq(feePlan.id, p.id));
    }
  });
});
