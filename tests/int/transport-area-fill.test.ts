import "./setup";
import { readdirSync, readFileSync } from "node:fs";
import { sql } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { db } from "@/lib/db/client";
import type { FeeYear } from "@/lib/fees/terms";
import { transportFacts, type TransportLine } from "@/lib/transport/facts";

// Stage 3 task 2.3: the filling of the migration `s3_area`, run on rows of its own, and the pure function beside it.
const migrations = "supabase/migrations";
const file = readdirSync(migrations).find((f) => f.endsWith("_s3_area.sql"))!;
const source = readFileSync(`${migrations}/${file}`, "utf8").split("-- fill:")[1]!.split("-- fill ends")[0]!;
const stop = /DO \$\$[\s\S]*?END \$\$/.exec(readFileSync(`${migrations}/${file}`, "utf8"))![0];
const fill = source.slice(source.indexOf("\n") + 1); // the rest of the marker's own line is a comment

const year: FeeYear = { startDate: "2027-04-01", termMonths: [7, 480, 3584] };
const ALL = 2 ** 31 - 1;
const to = (bit: number) => 2 ** (bit + 1) - 1;
const uid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const [OURS, THEIRS] = [uid(1), uid(2)]; // institutions
const [BANIYAS, WATHBA, ELSEWHERE] = [uid(11), uid(12), uid(13)]; // ELSEWHERE is the other institution's

const line = (areaId: string, monthMask = ALL, untickedMask: number | null = null): TransportLine => ({
  kind: "transport",
  areaId,
  monthMask,
  untickedMask,
  isRemoved: false,
});
type Case = {
  name: string;
  lines: TransportLine[];
  optIn?: boolean;
  student?: string;
  form?: string;
  unfrozen?: boolean;
  want: { area: string | null; rides: boolean; until: string | null };
};
const want = (area: string | null, rides: boolean, until: string | null = null) => ({ area, rides, until });

const CASES: Case[] = [
  { name: "one area billed all year", lines: [line(BANIYAS)], optIn: true, want: want(BANIYAS, true) },
  {
    name: "two areas",
    lines: [line(BANIYAS, to(8)), line(WATHBA, 3584)],
    optIn: true,
    student: BANIYAS,
    want: want(WATHBA, true),
  },
  {
    name: "stopped after November",
    lines: [line(BANIYAS, to(7))],
    optIn: true,
    want: want(BANIYAS, true, "2027-11-30"),
  },
  {
    name: "stopped after January",
    lines: [line(BANIYAS, to(9))],
    optIn: true,
    want: want(BANIYAS, true, "2028-01-31"),
  },
  {
    name: "every month unticked",
    lines: [line(BANIYAS, 0)],
    optIn: true,
    student: WATHBA,
    want: want(WATHBA, true),
  },
  {
    name: "no line and an area of the other institution",
    lines: [],
    student: ELSEWHERE,
    form: BANIYAS,
    want: want(BANIYAS, false),
  },
  { name: "no line and only a form", lines: [], form: WATHBA, want: want(WATHBA, false) },
  { name: "billed without uses transport", lines: [line(BANIYAS)], want: want(BANIYAS, true) },
  {
    name: "withdrawn in November",
    lines: [line(BANIYAS, to(7), 3584 | 256)],
    optIn: true,
    want: want(BANIYAS, true),
  },
  {
    name: "a line taken off before approval",
    lines: [{ ...line(BANIYAS), isRemoved: true }],
    optIn: true,
    student: WATHBA,
    want: want(WATHBA, true),
  },
  { name: "a plan not frozen yet", lines: [line(BANIYAS)], unfrozen: true, form: WATHBA, want: want(WATHBA, false) },
];

describe("the filling of the year's area", () => {
  it("gives each kind of enrolment its area, its use of transport and its last day, as the pure function does", async () => {
    const rollback = new Error("rollback");
    let got: Record<string, unknown>[] = [];
    await db()
      .transaction(async (tx) => {
        // the same names without a schema: pg_temp is searched first, so the statement reads and writes these
        for (const table of [
          sql`fee_plan (id uuid, frozen_at timestamptz, months_from date, term_months int[])`,
          sql`fee_plan_line (fee_plan_id uuid, kind text, area_id uuid, month_mask int, unticked_mask int, is_removed bool)`,
          sql`area (id uuid, institution_id uuid)`,
          sql`student (id uuid, area_id uuid)`,
          sql`application (id uuid, area_id uuid)`,
          sql`enrolment (id uuid, student_id uuid, institution_id uuid, application_id uuid, fee_plan_id uuid,
            area_id uuid, transport_opt_in bool, transport_until date)`,
        ])
          await tx.execute(sql`create temp table ${table} on commit drop`);
        for (const [id, at] of [
          [BANIYAS, OURS],
          [WATHBA, OURS],
          [ELSEWHERE, THEIRS],
        ])
          await tx.execute(sql`insert into area values (${id}, ${at})`);
        for (const [i, c] of CASES.entries()) {
          const id = uid(100 + i);
          await tx.execute(
            sql`insert into fee_plan values (${id}, ${c.unfrozen ? null : new Date().toISOString()}::timestamptz, ${year.startDate}, ${`{${year.termMonths}}`}::int[])`,
          );
          for (const l of c.lines)
            await tx.execute(
              sql`insert into fee_plan_line values (${id}, ${l.kind}, ${l.areaId}, ${l.monthMask}, ${l.untickedMask ?? null}, ${l.isRemoved})`,
            );
          await tx.execute(sql`insert into student values (${id}, ${c.student ?? null})`);
          await tx.execute(sql`insert into application values (${id}, ${c.form ?? null})`);
          await tx.execute(
            sql`insert into enrolment values (${id}, ${id}, ${OURS}, ${id}, ${id}, null, ${c.optIn ?? false}, null)`,
          );
        }
        await tx.execute(sql.raw(fill));
        got = await tx.execute(sql`select area_id as area, transport_opt_in as rides, transport_until::text as until
          from pg_temp.enrolment order by id`);
        throw rollback;
      })
      .catch((e) => {
        if (e !== rollback) throw e;
      });

    expect(CASES.map((c, i) => [c.name, got[i]])).toEqual(CASES.map((c) => [c.name, c.want]));
    for (const c of CASES.filter((x) => !x.unfrozen)) {
      const pure = transportFacts(year, c.lines);
      // without a billed line it says nothing: the filling then takes the area from the child or the form
      if (!c.lines.some((l) => l.monthMask && !l.isRemoved)) expect(pure, c.name).toBeNull();
      else expect(pure, c.name).toEqual({ areaId: c.want.area, transportOptIn: true, transportUntil: c.want.until });
    }
  });

  it("stops, with a count, when a child with transport would have no area", async () => {
    const onOwn = sql.raw(stop.replaceAll("public.enrolment", "pg_temp.enrolment"));
    const attempt = (areaId: string | null) =>
      db().transaction(async (tx) => {
        await tx.execute(sql`create temp table enrolment (area_id uuid, transport_opt_in bool) on commit drop`);
        await tx.execute(sql`insert into enrolment values (${areaId}, true), (null, false)`);
        await tx.execute(onOwn);
      });
    await attempt(BANIYAS);
    await expect(attempt(null)).rejects.toMatchObject({
      cause: { message: "1 enrolments use transport and have no area: nothing is changed" },
    });
  });
});
