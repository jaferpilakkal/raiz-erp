import "./setup";
import { and, eq } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db/client";
import {
  academicYear,
  application,
  enrolment,
  feePlan,
  feePlanLine,
  feeType,
  feeTypeAmount,
  student,
} from "@/lib/db/schema";
import { EVERY_MONTH } from "@/lib/fees/terms";
import { frozenPlan } from "@/tests/factories";
import { areaId, broken, BUDS, fixtures, gradeId, OLD_YEAR, OMAR, RLC, RZG, YEAR, YEAR_RZG } from "./forms";

// M11 task 1: month_mask and term on fee_plan_line
describe("fee_plan_line months and terms", () => {
  it("refuses a one-time line without a term, a monthly one with a term, a mask below 0, a repeated transport area", async () => {
    const [p] = await db()
      .insert(feePlan)
      .values({ institutionId: RLC, academicYearId: YEAR, gradeId: await gradeId("GRADE-7"), admissionType: "new" })
      .returning();
    const line = { feePlanId: p.id, label: "Crafted", amount: 10 };
    const [baniyas, wathba] = [await areaId("Baniyas"), await areaId("Al Wathba")];
    try {
      expect(
        await broken(
          db()
            .insert(feePlanLine)
            .values({ ...line, kind: "adhoc", chargeBasis: "one_time" }),
        ),
      ).toBe("fee_plan_line_term_basis");
      expect(
        await broken(
          db()
            .insert(feePlanLine)
            .values({ ...line, kind: "adhoc", chargeBasis: "monthly", term: 1 }),
        ),
      ).toBe("fee_plan_line_term_basis");
      expect(
        await broken(
          db()
            .insert(feePlanLine)
            .values({ ...line, kind: "adhoc", chargeBasis: "one_time", term: 4 }),
        ),
      ).toBe("fee_plan_line_term");
      expect(
        await broken(
          db()
            .insert(feePlanLine)
            .values({ ...line, kind: "adhoc", chargeBasis: "monthly", monthMask: -1 }),
        ),
      ).toBe("fee_plan_line_month_mask");

      const t = { ...line, kind: "transport" as const, chargeBasis: "monthly" as const, standardAmount: 10 };
      await db()
        .insert(feePlanLine)
        .values({ ...t, areaId: baniyas });
      expect(
        await broken(
          db()
            .insert(feePlanLine)
            .values({ ...t, areaId: baniyas }),
        ),
      ).toBe("fee_plan_line_transport_area");
      expect(
        await broken(
          db()
            .insert(feePlanLine)
            .values({ ...t, areaId: wathba }),
        ),
      ).toBe("");

      const [one] = await db()
        .insert(feePlanLine)
        .values({ ...line, kind: "adhoc", chargeBasis: "one_time", term: 1 })
        .returning();
      expect(one.monthMask).toBe(EVERY_MONTH);
      expect(one.term).toBe(1);
    } finally {
      await db().delete(feePlan).where(eq(feePlan.id, p.id));
    }
  });

  it("an approved plan keeps its year's months; a year's terms have their months, in order and inside it (ADR-050)", async () => {
    const at = { institutionId: RLC, academicYearId: YEAR, gradeId: await gradeId("GRADE-7") };
    const plan = { ...at, admissionType: "new" as const };
    expect(
      await broken(
        db()
          .insert(feePlan)
          .values({ ...plan, frozenAt: new Date() }),
      ),
    ).toBe("fee_plan_frozen_year");
    const keeps = (termMonths: [number, number, number]) =>
      broken(
        db()
          .insert(feePlan)
          .values({ ...plan, ...frozenPlan(), termMonths }),
      );
    const bills = (termMonths: [number, number, number]) =>
      broken(db().update(academicYear).set({ termMonths }).where(eq(academicYear.id, YEAR)));
    for (const months of [
      [7, 0, 3584],
      [7, 3584, 480],
      [7, 492, 3584],
    ] as [number, number, number][]) {
      expect(await keeps(months)).not.toBe("");
      expect(await bills(months)).not.toBe("");
    }
    expect(await bills([7, 480, 7680])).not.toBe(""); // a thirteenth month: past the year's last day
  });
});

describe("a fee, a plan, a form and an enrolment stay in one institution and year (DR-20)", () => {
  const f = fixtures("pairs");
  afterAll(f.cleanup);

  it("each wrong pairing is refused by the database, by name", async () => {
    const [g7, g8, kg1] = [await gradeId("GRADE-7"), await gradeId("GRADE-8"), await gradeId("KG-1")];
    const planAt = (institutionId: string, academicYearId: string, grade: string) =>
      db()
        .insert(feePlan)
        .values({ institutionId, academicYearId, gradeId: grade, admissionType: "new" })
        .returning({ id: feePlan.id });
    expect(await broken(planAt(RLC, YEAR, kg1))).toBe("fee_plan_grade_fk"); // the other institution's grade

    const [[here], [there]] = [await planAt(RLC, YEAR, g7), await planAt(RZG, YEAR_RZG, kg1)];
    const typeAt = async (institutionId: string, academicYearId: string) =>
      (
        await db()
          .select({ id: feeType.id })
          .from(feeType)
          .where(and(eq(feeType.institutionId, institutionId), eq(feeType.academicYearId, academicYearId)))
      )[0]?.id;
    const [club] = await db()
      .insert(feeType)
      .values({
        institutionId: RLC,
        academicYearId: OLD_YEAR,
        name: `Old club ${Date.now()}`,
        chargeBasis: "monthly",
        appliesTo: "selected",
        sortOrder: 99,
      })
      .returning({ id: feeType.id });
    try {
      const line = (feeTypeId: string) =>
        broken(
          db().insert(feePlanLine).values({
            feePlanId: here!.id,
            kind: "fee_type",
            feeTypeId,
            label: "Club",
            chargeBasis: "monthly",
            amount: 1,
            standardAmount: 1,
          }),
        );
      const [mine, theirs] = [(await typeAt(RLC, YEAR))!, (await typeAt(RZG, YEAR_RZG))!];
      expect(await line(theirs)).toBe("fee_plan_line_fee_type_scope"); // the other institution's fee type
      expect(await line(club!.id)).toBe("fee_plan_line_fee_type_scope"); // its own, of another year
      expect(await line(mine)).toBe("");
      const moved = db().update(feePlanLine).set({ feeTypeId: theirs }).where(eq(feePlanLine.feePlanId, here!.id));
      expect(await broken(moved)).toBe("fee_plan_line_fee_type_scope"); // nor changed to it later
      const bus = { feePlanId: here!.id, kind: "transport" as const, label: "Bus", chargeBasis: "monthly" as const };
      const ride = (area: string) =>
        broken(db().insert(feePlanLine).values({ ...bus, areaId: area, amount: 1, standardAmount: 1 })); // prettier-ignore
      expect(await ride(await areaId("Baniyas", RZG))).toBe("fee_plan_line_area_scope");
      expect(await ride(await areaId("Baniyas"))).toBe("");
      const amount = (feeTypeId: string, grade: string) =>
        broken(db().insert(feeTypeAmount).values({ feeTypeId, gradeId: grade, amount: 1 }));
      expect(await amount(club!.id, kg1)).toBe("fee_type_amount_scope");
      expect(await amount(club!.id, g7)).toBe("");

      const [own, other] = [await f.submit(), await f.submit({ institutionId: RZG, programId: BUDS, gradeId: kg1 })];
      const take = (feePlanId: string) =>
        broken(db().update(application).set({ feePlanId }).where(eq(application.id, own)));
      expect(await take(there!.id)).toBe("application_fee_plan_fk");
      expect(await take(here!.id)).toBe("");

      const [omar] = await db().select({ id: student.id }).from(student).where(eq(student.admissionNo, OMAR));
      const set = (change: Partial<typeof enrolment.$inferInsert>) =>
        broken(db().update(enrolment).set(change).where(eq(enrolment.studentId, omar!.id)));
      expect(await set({ applicationId: other })).toBe("enrolment_application_fk"); // the other institution's form
      expect(await set({ applicationId: own })).toBe("enrolment_application_fk"); // its own, for another year
      expect(await set({ gradeId: g8 })).toBe("enrolment_fee_plan_fk"); // a grade its plan was not priced for
      expect(await set({ feePlanId: here!.id })).toBe("enrolment_fee_plan_fk");
    } finally {
      await f.cleanup();
      await db().delete(feePlan).where(eq(feePlan.id, here!.id));
      await db().delete(feePlan).where(eq(feePlan.id, there!.id));
      await db().delete(feeTypeAmount).where(eq(feeTypeAmount.feeTypeId, club!.id));
      await db().delete(feeType).where(eq(feeType.id, club!.id));
    }
  });
});
