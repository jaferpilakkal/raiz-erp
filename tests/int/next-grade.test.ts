import "./setup";
import { and, eq, inArray } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db/client";
import { nextGrades } from "@/lib/db/next-grade";
import { nextGrade, program } from "@/lib/db/schema";
import { withActor } from "@/lib/db/with-actor";
import { saveNextGrades } from "@/lib/workflows/masters";
import { gradeId } from "./forms";

const RZG = "11111111-1111-4111-8111-111111111111";
const RLC = "22222222-2222-4222-8222-222222222222";
const ADMIN = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";

const rowsOf = (id: string) => db().select().from(nextGrade).where(eq(nextGrade.gradeId, id));
const nextOf = async (institutionId: string, id: string) =>
  (await nextGrades(institutionId)).find((g) => g.id === id)!.next;

describe("each grade's next grade (screen 10)", async () => {
  const [prek, kg1, kg2] = [await gradeId("PRE-KG", RZG), await gradeId("KG-1", RZG), await gradeId("KG-2", RZG)];
  const [g1, g2, g9] = [await gradeId("GRADE-1", RLC), await gradeId("GRADE-2", RLC), await gradeId("GRADE-9", RLC)];
  // the migration's fill, put back after the tests
  afterAll(async () => {
    await saveNextGrades(ADMIN, { institutionId: RZG, next: { [prek]: kg1 } });
  });

  it("the migration filled today's: KG-2 to GRADE-1 at the other institution, GRADE-9 leaves", async () => {
    expect(await nextOf(RZG, prek)).toMatchObject({ id: kg1 });
    expect(await nextOf(RZG, kg2)).toMatchObject({ id: g1, institutionId: RLC });
    expect(await nextOf(RLC, g9)).toBeNull();
  });

  it("saves a grade at the other institution or Leaves, one row per grade", async () => {
    expect(await saveNextGrades(ADMIN, { institutionId: RZG, next: { [prek]: g2 } })).toEqual({ ok: true });
    expect(await saveNextGrades(ADMIN, { institutionId: RZG, next: { [prek]: "leaves" } })).toEqual({ ok: true });
    expect(await rowsOf(prek)).toEqual([{ gradeId: prek, institutionId: RZG, nextGradeId: null }]);
    // "" leaves the row as it is
    expect(await saveNextGrades(ADMIN, { institutionId: RZG, next: { [prek]: "" } })).toEqual({ ok: true });
    expect(await rowsOf(prek)).toHaveLength(1);
  });

  it("refuses itself, another institution's grade row and a grade of a switched-off program", async () => {
    const save = (next: Record<string, string>) => saveNextGrades(ADMIN, { institutionId: RZG, next });
    const refused = (code: string) => ({ ok: false, error: { code } });
    expect(await save({ [prek]: prek })).toMatchObject(refused("same_grade"));
    expect(await save({ [g1]: kg1 })).toMatchObject(refused("not_found"));

    // only the programs that are on now are switched off, and only they are switched on again
    const on = (
      await db()
        .select({ id: program.id })
        .from(program)
        .where(and(eq(program.institutionId, RLC), eq(program.isActive, true)))
    ).map((p) => p.id);
    const off = (isActive: boolean) =>
      withActor(ADMIN, "test", (tx) => tx.update(program).set({ isActive }).where(inArray(program.id, on)));
    const before = await rowsOf(prek);
    await off(false);
    try {
      expect(await save({ [prek]: g2 })).toMatchObject(refused("switched_off"));
      expect(await rowsOf(prek)).toEqual(before);
      // one picked before the switch-off and sent back unchanged does not stop the save
      expect(await save({ [kg2]: g1 })).toEqual({ ok: true });
    } finally {
      await off(true);
    }
  });
});
