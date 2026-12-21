import "./setup";
import { readFileSync } from "node:fs";
import { sql } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { db } from "@/lib/db/client";
import { RLC, RZG } from "./forms";

// Replays the three hand-written data statements of the Stage 2 classes migration on temp copies of the tables,
// then rolls back (CI runs the real migration only on an empty division table).
const file = readFileSync("supabase/migrations/20261221205337_s2_classes.sql", "utf8");
const parts = file.split("--> statement-breakpoint");
const pick = (needle: string) => {
  const st = parts.find((p) => p.includes(needle));
  expect(st).toBeTruthy();
  return st!;
};
// The temp tables shadow the real ones only by their bare names, so the "public." qualifier goes.
const bare = (st: string) => st.replaceAll("public.", "");
const SINCE = bare(pick("UPDATE public.division d SET class_teacher_since"));
const FREE = bare(pick("s2_classes freed"));
const GUARD = bare(pick("s2_classes found"));

const day = (yearsFromToday: number, from = new Date()) => {
  const d = new Date(from);
  d.setUTCFullYear(d.getUTCFullYear() + yearsFromToday);
  return d.toISOString().slice(0, 10);
};
const ENDED = "e0000000-0000-4000-8000-000000000001"; // a year that ended last year
const OPEN = "e0000000-0000-4000-8000-000000000002"; // a year that ends next year
const ENDED_START = day(-2);
const OPEN_START = day(-1);
const uid = (n: number) => `a0000000-0000-4000-8000-00000000000${n}`;
const staff = (n: number) => `b0000000-0000-4000-8000-00000000000${n}`;
const div = (n: number) => `c0000000-0000-4000-8000-00000000000${n}`;

type Row = { id: string; class_teacher_id: string | null; since: string | null };
type Div = [id: string, inst: string, year: string, teacher: string | null];

/** Builds the temp tables, inserts the rows, runs the statements in order, reads the divisions, rolls back. */
async function replay(divisions: Div[], statements: string[]): Promise<Record<string, Row>> {
  const ROLLBACK = new Error("rollback");
  let seen: Row[] = [];
  await db()
    .transaction(async (tx) => {
      await tx.execute(
        sql`create temp table division (id uuid, institution_id uuid, academic_year_id uuid, class_teacher_id uuid, class_teacher_since date) on commit drop`,
      );
      await tx.execute(sql`create temp table academic_year (id uuid, start_date date, end_date date) on commit drop`);
      await tx.execute(sql`create temp table staff_member (id uuid, user_id uuid) on commit drop`);
      await tx.execute(
        sql`create temp table staff_access (user_id uuid, institution_id uuid, role text) on commit drop`,
      );
      await tx.execute(
        sql`insert into academic_year values (${ENDED}, ${ENDED_START}, ${day(-1)}), (${OPEN}, ${OPEN_START}, ${day(1)})`,
      );
      // staff 1: teacher at RZG; 2: teacher only at RLC; 3: no login; 4: teacher at RZG (second one)
      await tx.execute(
        sql`insert into staff_member values (${staff(1)}, ${uid(1)}), (${staff(2)}, ${uid(2)}), (${staff(3)}, null), (${staff(4)}, ${uid(4)})`,
      );
      await tx.execute(
        sql`insert into staff_access values (${uid(1)}, ${RZG}, 'teacher'), (${uid(2)}, ${RLC}, 'teacher'), (${uid(4)}, ${RZG}, 'teacher')`,
      );
      for (const [id, inst, year, teacher] of divisions)
        await tx.execute(
          sql`insert into division (id, institution_id, academic_year_id, class_teacher_id) values (${id}, ${inst}, ${year}, ${teacher})`,
        );
      for (const st of statements) await tx.execute(sql.raw(st));
      seen = [
        ...(await tx.execute<Row>(sql`select id, class_teacher_id, class_teacher_since::text as since from division`)),
      ];
      throw ROLLBACK;
    })
    .catch((e) => {
      if (e !== ROLLBACK) throw e;
    });
  return Object.fromEntries(seen.map((r) => [r.id, r]));
}

/** The text of an error and of its causes (the driver's message sits in the cause). */
const message = (e: unknown): string =>
  e instanceof Error ? `${e.message} ${e.cause ? message(e.cause) : ""}` : String(e);

describe("migration s2_classes: its data statements on real-looking rows", () => {
  it("fills 'since' with the year's first day for a class with a teacher, and leaves a class without one empty", async () => {
    const r = await replay(
      [
        [div(1), RZG, OPEN, staff(1)],
        [div(2), RZG, ENDED, staff(3)],
        [div(3), RZG, OPEN, null],
      ],
      [SINCE],
    );
    expect(r[div(1)].since).toBe(OPEN_START);
    expect(r[div(2)].since).toBe(ENDED_START);
    expect(r[div(3)].since).toBeNull();
  });

  it("frees a class of an open year whose teacher has no login or holds the Teacher role only elsewhere, and keeps the rest", async () => {
    const r = await replay(
      [
        [div(1), RZG, OPEN, staff(3)], // no login
        [div(2), RZG, OPEN, staff(2)], // Teacher only at RLC
        [div(3), RZG, OPEN, staff(1)], // Teacher at this institution
      ],
      [SINCE, FREE],
    );
    expect(r[div(1)]).toMatchObject({ class_teacher_id: null, since: null });
    expect(r[div(2)]).toMatchObject({ class_teacher_id: null, since: null });
    expect(r[div(3)]).toMatchObject({ class_teacher_id: staff(1), since: OPEN_START });
  });

  it("keeps the teacher of a year that has ended, with its 'since', even without the Teacher role", async () => {
    const r = await replay([[div(1), RZG, ENDED, staff(3)]], [SINCE, FREE]);
    expect(r[div(1)]).toMatchObject({ class_teacher_id: staff(3), since: ENDED_START });
  });

  it("stops when a teacher with the Teacher role still holds two classes in one year at one institution", async () => {
    const run = replay(
      [
        [div(1), RZG, OPEN, staff(1)],
        [div(2), RZG, OPEN, staff(1)],
      ],
      [SINCE, FREE, GUARD],
    );
    await expect(run).rejects.toSatisfy((e) => message(e).includes("s2_classes found 1 teachers"));
  });

  it("does not stop for two classes of a name without a login: the free step emptied them first", async () => {
    const r = await replay(
      [
        [div(1), RZG, OPEN, staff(3)],
        [div(2), RZG, OPEN, staff(3)],
      ],
      [SINCE, FREE, GUARD],
    );
    expect(r[div(1)].class_teacher_id).toBeNull();
    expect(r[div(2)].class_teacher_id).toBeNull();
  });
});
