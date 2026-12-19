import "./setup";
import { eq } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";
import { feeFingerprint } from "@/lib/applications/fee-plan";
import { db } from "@/lib/db/client";
import { application, area, enrolment, feePlanLine, transportRate } from "@/lib/db/schema";
import { withActor } from "@/lib/db/with-actor";
import { approveApplication } from "@/lib/workflows/approve";
import { correctApplication } from "@/lib/workflows/correct";
import { saveTransport } from "@/lib/workflows/masters";
import { areaId, broken, code, fixtures, gradeId, OFFICER, RLC, row, RZG, view, YEAR_RZG } from "./forms";
import { SUPER } from "./books";
import { ten } from "@/tests/factories";

// M13 task 1: a frozen plan can hold one transport line per area; both read back and a correction keeps both.
const f = fixtures(`m13transport-${Date.now()}`);
afterAll(f.cleanup);

const lines = async (id: string) => {
  const [e] = await db().select().from(enrolment).where(eq(enrolment.applicationId, id));
  return db().select().from(feePlanLine).where(eq(feePlanLine.feePlanId, e.feePlanId));
};
const transportKeys = async (id: string) =>
  (await view(id)).result!.lines.filter((l) => l.kind === "transport").map((l) => [l.key, l.area, l.annual]);

describe("transport by area (plan M13 decision 1)", () => {
  it("a frozen plan with two transport rows reads both back, and a grade correction keeps both areas", async () => {
    const id = await f.submit({ transportOptIn: "yes" });
    await f.confirm(id);
    const v = await view(id);
    expect(
      code(
        await approveApplication(OFFICER, id, {
          seen: { version: v.plan?.version ?? 0, fees: feeFingerprint(v.result!) },
        }),
      ),
    ).toBe("ok");
    const [first] = (await lines(id)).filter((l) => l.kind === "transport");
    const wathba = await areaId("Al Wathba");
    // Baniyas Apr–Jun, Al Wathba from September: the second row is inserted directly with its own area
    await withActor(OFFICER, "test", async (tx) => {
      await tx
        .update(feePlanLine)
        .set({ monthMask: ten(0b0000000111) })
        .where(eq(feePlanLine.id, first.id));
      await tx.insert(feePlanLine).values({
        feePlanId: first.feePlanId,
        kind: "transport",
        areaId: wathba,
        label: "Transportation fee",
        chargeBasis: "monthly",
        amount: 380,
        standardAmount: 380,
        sortOrder: 99,
        monthMask: ten(0b1111111000),
      });
    });
    const expected = [
      ["transport", "Baniyas", 990],
      [`transport:${wathba}`, "Al Wathba", 2660],
    ];
    expect(await transportKeys(id)).toEqual(expected);

    const a = await row(id);
    const input = {
      version: a.version,
      gradeId: await gradeId("GRADE-6"),
      admissionType: a.admissionType,
      admissionDate: a.admissionDate!, // an approved form has its confirmed date
    };
    const preview = await correctApplication(OFFICER, id, { ...input, seen: null });
    expect(code(preview)).toBe("check_fees");
    const seen = (preview as { error: { preview: { fees: string } } }).error.preview.fees;
    expect(code(await correctApplication(OFFICER, id, { ...input, seen }))).toBe("ok");
    // both areas survive; the ticks follow the admission date today (keeping them is M13 task 7)
    expect((await transportKeys(id)).map((t) => t.slice(0, 2))).toEqual(expected.map((t) => t.slice(0, 2)));
    const stored = (await lines(id)).filter((l) => l.kind === "transport");
    expect(stored.map((l) => l.areaId).sort()).toEqual([first.areaId, wathba].sort());
  });
  it("a re-freeze keeps the first transport row's own area, not the form's (review of tasks 1-2)", async () => {
    const id = await f.submit({ transportOptIn: "no" });
    await f.confirm(id);
    const v = await view(id);
    expect(
      code(
        await approveApplication(OFFICER, id, {
          seen: { version: v.plan?.version ?? 0, fees: feeFingerprint(v.result!) },
        }),
      ),
    ).toBe("ok");
    const [tuition] = (await lines(id)).filter((l) => l.kind === "tuition");
    const wathba = await areaId("Al Wathba");
    expect((await row(id)).areaId).not.toBe(wathba);
    // the plan's only transport row, added later for another area than the form's (F2's + Add fee, task 4)
    await withActor(OFFICER, "test", async (tx) => {
      await tx.insert(feePlanLine).values({
        feePlanId: tuition.feePlanId,
        kind: "transport",
        areaId: wathba,
        label: "Transportation fee",
        chargeBasis: "monthly",
        amount: 380,
        standardAmount: 380,
        sortOrder: 99,
        monthMask: ten(0b1111111000),
      });
    });
    const a = await row(id);
    const input = {
      version: a.version,
      gradeId: await gradeId("GRADE-6"),
      admissionType: a.admissionType,
      admissionDate: a.admissionDate!,
    };
    const preview = await correctApplication(OFFICER, id, { ...input, seen: null });
    const seen = (preview as { error: { preview: { fees: string } } }).error.preview.fees;
    expect(code(await correctApplication(OFFICER, id, { ...input, seen }))).toBe("ok");
    const stored = (await lines(id)).filter((l) => l.kind === "transport");
    expect(stored.map((l) => l.areaId)).toEqual([wathba]);
    expect((await transportKeys(id)).map((t) => t.slice(0, 2))).toEqual([["transport", "Al Wathba"]]);
  });
});

describe("each institution's own areas (ADR-048; A3)", () => {
  it("an area added at one is not at the other, and a child of the other cannot hold it", async () => {
    const newArea = { name: `Own area ${Date.now()}`, monthly: 300 };
    expect(await saveTransport(SUPER, { institutionId: RZG, academicYearId: YEAR_RZG, monthly: {}, newArea })).toEqual({
      ok: true,
    });
    const made = await db().select().from(area).where(eq(area.name, newArea.name));
    try {
      expect(made.map((a) => a.institutionId)).toEqual([RZG]);
      const id = await f.submit(); // Raiz Learning Centre's
      const hold = (areaId: string) => broken(db().update(application).set({ areaId }).where(eq(application.id, id)));
      expect(await hold(made[0]!.id)).toBe("application_area_fk");
      expect(await hold(await areaId("Baniyas", RZG))).toBe("application_area_fk"); // the same name is another area
      expect(await hold(await areaId("Al Wathba", RLC))).toBe("");
    } finally {
      await db().delete(transportRate).where(eq(transportRate.areaId, made[0]!.id));
      await db().delete(area).where(eq(area.id, made[0]!.id));
    }
  });
});
