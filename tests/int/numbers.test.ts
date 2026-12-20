import "./setup";
import { and, eq, inArray, sql } from "drizzle-orm";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { db, type Tx } from "@/lib/db/client";
import { nextNumber, seriesYear } from "@/lib/db/numbers";
import { academicYear, institution, numberCounter } from "@/lib/db/schema";
import { withActor } from "@/lib/db/with-actor";
import { NoNumbersLeft, takeNumber } from "@/lib/workflows/collection/numbers";
import { RLC } from "./forms";
import { aprilYear } from "@/tests/factories";

// The receipt and credit-note counter (ADR-027, plan M10 task 5), on two fictional years of its own.
const ADMIN = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
let Y1: string, Y2: string;
let original: typeof institution.$inferSelect;

const DAY = "2091-05-10"; // in Y1
const take = (on = DAY, kind: "receipt" | "credit_note" = "receipt") =>
  withActor(ADMIN, "test", (tx) => takeNumber(tx, { institutionId: RLC, kind, on }));
const next = async (on = DAY, kind: "receipt" | "credit_note" = "receipt") =>
  nextNumber((await seriesYear(db(), RLC, on))!, kind, on);
const setY1 = (set: Partial<typeof academicYear.$inferInsert>) =>
  withActor(ADMIN, "test", (tx) => tx.update(academicYear).set(set).where(eq(academicYear.id, Y1)));
const setRlc = (set: Partial<typeof institution.$inferInsert>) =>
  withActor(ADMIN, "test", (tx) => tx.update(institution).set(set).where(eq(institution.id, RLC)));
const counters = () =>
  db()
    .select()
    .from(numberCounter)
    .where(inArray(numberCounter.academicYearId, [Y1, Y2]));

beforeAll(async () => {
  [original] = await db().select().from(institution).where(eq(institution.id, RLC));
  const years = await withActor(ADMIN, "test", (tx) =>
    tx
      .insert(academicYear)
      .values([
        { ...aprilYear, institutionId: RLC, label: "2091-2092", startDate: "2091-04-01", endDate: "2092-03-31" },
        { ...aprilYear, institutionId: RLC, label: "2092-2093", startDate: "2092-04-01", endDate: "2093-03-31" },
      ])
      .returning({ id: academicYear.id }),
  );
  [Y1, Y2] = years.map((y) => y.id);
});
afterEach(async () => {
  await withActor(ADMIN, "cleanup", async (tx) => {
    await tx.execute(sql`set local session_replication_role = replica`); // a counter never goes, by trigger
    await tx.delete(numberCounter).where(inArray(numberCounter.academicYearId, [Y1, Y2]));
    await tx.execute(sql`set local session_replication_role = origin`);
    await tx.update(academicYear).set({ receiptStart: 1, creditNoteStart: 1 }).where(eq(academicYear.id, Y1));
    const { receiptNoFormat, creditNoteFormat } = original;
    await tx.update(institution).set({ receiptNoFormat, creditNoteFormat }).where(eq(institution.id, RLC));
  });
});
afterAll(async () => {
  await withActor(ADMIN, "cleanup", (tx) => tx.delete(academicYear).where(inArray(academicYear.id, [Y1, Y2])));
});

describe("takeNumber and nextNumber (ADR-027)", () => {
  it("with no row both give the first number, and the next number is what the next take issues", async () => {
    expect(await next()).toBe("RLC-T1-2091-0001");
    expect(await take()).toBe("RLC-T1-2091-0001");
    expect(await next()).toBe("RLC-T1-2091-0002");
    expect(await take("2091-09-15")).toBe("RLC-T2-2091-0002"); // {T} is the term of the date
    expect(await next("2092-01-20")).toBe("RLC-T3-2091-0003");
    expect(await take("2092-01-20")).toBe("RLC-T3-2091-0003");
  });

  it("numbers are consecutive; years and kinds count separately", async () => {
    expect([await take(), await take(), await take()]).toEqual([
      "RLC-T1-2091-0001",
      "RLC-T1-2091-0002",
      "RLC-T1-2091-0003",
    ]);
    expect(await take("2092-05-01")).toBe("RLC-T1-2092-0001");
    expect(await take(DAY, "credit_note")).toBe("RLC-CN-2091-0001");
    expect(await next(DAY, "credit_note")).toBe("RLC-CN-2091-0002");
  });

  it("a day outside every year is numbered in the next one, and after the last year in the last", async () => {
    expect(await take("2091-03-31")).toBe("RLC-T1-2091-0001"); // no year of its own before Y1
    expect(await take("2093-04-01")).toMatch(/^RLC-T[1-3]-2092-0001$/);
  });

  it("raising the first number skips ahead to it; lowering it changes nothing", async () => {
    await take();
    await take();
    await setY1({ receiptStart: 50 });
    expect(await next()).toBe("RLC-T1-2091-0050");
    expect(await take()).toBe("RLC-T1-2091-0050");
    await setY1({ receiptStart: 10 });
    expect(await next()).toBe("RLC-T1-2091-0051");
    expect(await take()).toBe("RLC-T1-2091-0051");
    expect(await next("2092-05-01")).toBe("RLC-T1-2092-0001"); // each year has its own first number (DR-51)
  });

  it("the database never lets a counter go down or away (DR-36)", async () => {
    await take();
    await take();
    const of = eq(numberCounter.academicYearId, Y1);
    const write = (fn: (tx: Tx) => Promise<unknown>) =>
      withActor(ADMIN, "test", fn).then(
        () => "written",
        (e: { cause?: Error }) => e.cause?.message,
      );
    const never = "number_counter never goes down";
    expect(await write((tx) => tx.update(numberCounter).set({ last: 1 }).where(of))).toBe(never);
    expect(await write((tx) => tx.update(numberCounter).set({ academicYearId: Y2 }).where(of))).toBe(never);
    expect(await write((tx) => tx.delete(numberCounter).where(of))).toBe(never);
    expect(await take()).toBe("RLC-T1-2091-0003");
  });

  it("a changed format affects the next number only", async () => {
    expect(await take()).toBe("RLC-T1-2091-0001");
    await setRlc({ receiptNoFormat: "RLC/{YY}/{NNNNN}" });
    expect(await take()).toBe("RLC/91/00002");
  });

  it("a rolled-back take gives its number back", async () => {
    await take();
    await expect(
      withActor(ADMIN, "test", async (tx) => {
        expect(await takeNumber(tx, { institutionId: RLC, kind: "receipt", on: DAY })).toBe("RLC-T1-2091-0002");
        throw new Error("the payment failed");
      }),
    ).rejects.toThrow("the payment failed");
    expect(await next()).toBe("RLC-T1-2091-0002");
    expect(await take()).toBe("RLC-T1-2091-0002");
  });

  it("collectors taking at once on separate connections get consecutive numbers, none lost or repeated", async () => {
    const issued = await Promise.all(
      Array.from({ length: 8 }, () =>
        withActor(ADMIN, "test", async (tx) => {
          const n = await takeNumber(tx, { institutionId: RLC, kind: "receipt", on: DAY });
          await tx.execute(sql`select pg_sleep(0.05)`); // the payment's other writes: the row stays locked meanwhile
          return n;
        }),
      ),
    );
    expect(issued.sort()).toEqual(Array.from({ length: 8 }, (_, i) => `RLC-T1-2091-000${i + 1}`));
    expect((await counters()).map((c) => c.last)).toEqual([8]);
  });

  it("past what the format can print: no_numbers_left, and nothing is written", async () => {
    const f = `${"A".repeat(29)}{T}{YYYY}{N}`; // 40 characters at 999999
    await setRlc({ receiptNoFormat: f });
    await setY1({ receiptStart: 999999 });
    expect(await next()).toBe(`${"A".repeat(29)}12091999999`);
    expect(await take()).toBe(`${"A".repeat(29)}12091999999`);
    expect(await next()).toBeNull();
    const failed = take();
    await expect(failed).rejects.toBeInstanceOf(NoNumbersLeft);
    await expect(failed).rejects.toMatchObject({ code: "no_numbers_left" });
    expect(
      await db()
        .select({ last: numberCounter.last })
        .from(numberCounter)
        .where(and(eq(numberCounter.academicYearId, Y1), eq(numberCounter.kind, "receipt"))),
    ).toEqual([{ last: 999999 }]);
  });
});
