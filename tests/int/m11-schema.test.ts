import "./setup";
import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { db } from "@/lib/db/client";
import { academicYear, feePlan, feePlanLine } from "@/lib/db/schema";
import { EVERY_MONTH } from "@/lib/fees/terms";
import { frozenPlan } from "@/tests/factories";
import { areaId, broken, gradeId, RLC, YEAR } from "./forms";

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
