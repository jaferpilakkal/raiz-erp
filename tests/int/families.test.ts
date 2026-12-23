import "./setup";
import { rolesFor } from "./users";
import { eq, inArray, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { frozenPlan } from "@/tests/factories";
import type { AuthUser, Grant } from "@/lib/authz";
import { db } from "@/lib/db/client";
import { familyMail } from "@/lib/db/email";
import { childrenOf, familiesOf, holdersOf, invitable, pendingFamilyRequests } from "@/lib/db/families";
import { enrolment, family, feePlan, feePlanLine, student } from "@/lib/db/schema";
import { officeHolds } from "@/lib/db/students";
import { BUDS, gradeId, JUNIOR, OLD_YEAR, OLD_YEARS, RLC, RZG, YEAR, YEAR_RZG } from "./forms";

// Stage 4 task 3.1: which families an office sees (DR-42, A14). The list's set-based reading is `officeHolds`' rule,
// and the two are compared on the same fictional data.
const TAG = `S4FAM-${Date.now()}`;
const user = (grants: Grant[], superAdmin = false): AuthUser => ({
  id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
  isActive: true,
  superAdmin,
  grants,
  institutionIds: grants.map((g) => g.institutionId),
});
const officerOf = (...ids: string[]) => user(ids.flatMap((id) => rolesFor("admission_officer", [id]).grants));
const OFFICE: Record<string, AuthUser> = { [RLC]: officerOf(RLC), [RZG]: officerOf(RZG) };

type Year = {
  at: string;
  old?: boolean;
  status: "enrolled" | "completed" | "withdrawn";
  endedOn?: string;
  tuition?: number;
};
const PLACES = async () => ({
  [RLC]: { now: YEAR, old: OLD_YEAR, grade: await gradeId("GRADE-7"), program: JUNIOR },
  [RZG]: { now: YEAR_RZG, old: OLD_YEARS[1]!, grade: await gradeId("KG-2"), program: BUDS },
});

const families: string[] = [];
const students: string[] = [];
const plans: string[] = [];

/** A family of fictional children, each with their years: a frozen plan with that tuition, nothing paid. */
async function make(children: Year[][]) {
  const places = await PLACES();
  const [{ id }] = await db().insert(family).values({}).returning({ id: family.id });
  families.push(id);
  for (const [i, years] of children.entries()) {
    const [{ id: studentId }] = await db()
      .insert(student)
      .values({
        familyId: id,
        admissionNo: `${TAG}-${students.length}`,
        fullName: `${TAG} child ${i}`,
        dob: "2018-01-01",
        gender: "girl",
      })
      .returning({ id: student.id });
    students.push(studentId);
    for (const y of years) {
      const p = places[y.at as typeof RLC];
      const facts = { institutionId: y.at, academicYearId: y.old ? p.old : p.now, gradeId: p.grade };
      const [fp] = await db()
        .insert(feePlan)
        .values({ ...facts, admissionType: "new", ...frozenPlan() })
        .returning();
      plans.push(fp!.id);
      if (y.tuition)
        await db()
          .insert(feePlanLine)
          .values({
            feePlanId: fp!.id,
            kind: "tuition",
            label: "Tuition fee",
            chargeBasis: "termly",
            amount: y.tuition,
            standardAmount: y.tuition,
            sortOrder: 0,
            monthMask: 0b111 | (0b1111 << 5) | (0b111 << 9),
          });
      await db()
        .insert(enrolment)
        .values({
          ...facts,
          studentId,
          programId: p.program,
          feePlanId: fp!.id,
          status: y.status,
          // a day that has passed: a year ended from a day to come is still at school (stage 4)
          statusEffectiveDate: y.status === "enrolled" ? null : (y.endedOn ?? (y.old ? "2026-03-31" : "2027-10-31")),
          statusReason: y.status === "withdrawn" ? "Fictional" : null,
        });
    }
  }
  return id;
}

const cases: Record<string, string> = {};
beforeAll(async () => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2027-12-01T08:00:00Z") }); // both years have begun
  const open = (at: string): Year => ({ at, status: "enrolled" });
  const left = (at: string, over: Partial<Year> = {}): Year => ({ at, status: "completed", ...over });
  cases.here = await make([[open(RLC)]]);
  cases.both = await make([[open(RLC)], [open(RZG)]]);
  cases.movedOwing = await make([[left(RZG, { old: true, tuition: 9000 }), open(RLC)]]);
  cases.movedPaid = await make([[left(RZG, { old: true }), open(RLC)]]);
  cases.gone = await make([[left(RZG, { old: true }), left(RLC, { status: "withdrawn" })]]);
  // KG 2 finished at Raiz Global; a place at the other one was given up later, before it began: never there (DR-06)
  cases.gaveUp = await make([[left(RZG, { old: true }), left(RLC, { status: "withdrawn", endedOn: "2027-02-10" })]]);
  // still at Raiz Global, the next place at the other one given up
  cases.stays = await make([
    [{ at: RZG, old: true, status: "enrolled" }, left(RLC, { status: "withdrawn", endedOn: "2027-02-10" })],
  ]);
  cases.goneTwo = await make([[left(RZG)], [left(RLC, { status: "withdrawn" })]]);
  cases.goneOwing = await make([[left(RZG, { old: true, tuition: 9000 }), left(RLC)]]);
});

afterAll(async () => {
  vi.useRealTimers();
  await db().delete(enrolment).where(inArray(enrolment.studentId, students));
  await db().delete(feePlan).where(inArray(feePlan.id, plans));
  await db().delete(student).where(inArray(student.id, students));
  await db().delete(family).where(inArray(family.id, families));
});

const seen = async (u: AuthUser) => {
  const mine = new Set((await familiesOf(u, families)).map((f) => f.id));
  return Object.keys(cases)
    .filter((k) => mine.has(cases[k]!))
    .sort();
};

describe("who sees which family", () => {
  it("the office of each institution by the rule, each family once", async () => {
    const atRlc = ["both", "gone", "goneOwing", "goneTwo", "here", "movedOwing", "movedPaid"];
    const atRzg = ["both", "gaveUp", "goneOwing", "goneTwo", "movedOwing", "stays"];
    expect(await seen(OFFICE[RLC])).toEqual(atRlc);
    expect(await seen(OFFICE[RZG])).toEqual(atRzg);
    expect(await seen(officerOf(RLC, RZG))).toEqual([...new Set([...atRlc, ...atRzg])].sort());
    expect(await seen(user([], true))).toEqual(Object.keys(cases).sort());
    expect(await seen(user([...rolesFor("accountant", [RLC]).grants]))).toEqual([]);
    const all = await familiesOf(officerOf(RLC, RZG), families);
    expect(all.length).toBe(new Set(all.map((f) => f.id)).size);
    // shown with the year still open, of each child once
    expect(
      all
        .find((f) => f.id === cases.both)!
        .children.map((c) => c.institutionId)
        .sort(),
    ).toEqual([RZG, RLC]);
    expect(all.find((f) => f.id === cases.movedPaid)!.children).toMatchObject([{ institutionId: RLC }]);
    expect(all.find((f) => f.id === cases.gaveUp)!.children).toMatchObject([{ institutionId: RZG }]);
    expect(await familyMail(cases.stays!)).toMatchObject({ institution: "Raiz Global" }); // who signs the login's mails
  });

  it("is `officeHolds` on the same data, and so is what a save asks", async () => {
    for (const at of [RLC, RZG]) {
      const listed = new Set((await familiesOf(OFFICE[at]!, families)).map((f) => f.id));
      for (const [name, id] of Object.entries(cases)) {
        const holds = await officeHolds(await childrenOf(id), at);
        expect([name, at, listed.has(id)]).toEqual([name, at, holds]);
        expect((await holdersOf(OFFICE[at]!, await childrenOf(id))).includes(at)).toBe(holds);
      }
    }
  });

  it("Invite all takes a family only while a child is at school or money is open (gap 5); all stay listed", async () => {
    for (const [name, id] of Object.entries(cases))
      await db().update(family).set({ loginEmail: `${name}.${TAG}@example.com`.toLowerCase() }).where(eq(family.id, id)); // prettier-ignore
    const listed = await familiesOf(officerOf(RLC, RZG), families);
    const names = (of: typeof listed) =>
      Object.keys(cases)
        .filter((k) => of.some((f) => f.id === cases[k]))
        .sort();
    expect(names(listed)).toEqual(Object.keys(cases).sort());
    expect(names(listed.filter((f) => invitable(f)))).toEqual([
      "both",
      "goneOwing",
      "here",
      "movedOwing",
      "movedPaid",
      "stays",
    ]);
  });

  it("a login without the right costs no query for the menu's number", async () => {
    const select = vi.spyOn(db(), "select");
    expect(await pendingFamilyRequests(user([...rolesFor("accountant", [RLC]).grants]))).toBe(0);
    expect(select).not.toHaveBeenCalled();
    select.mockRestore();
  });
});

describe("with 300 families", () => {
  const N = 300;
  const mine = sql`select id from student where admission_no like ${`${TAG}S-%`}`;
  beforeAll(async () => {
    const grade = await gradeId("GRADE-7");
    const kg = await gradeId("KG-2");
    await db().transaction(async (tx) => {
      // a third of them owe at Raiz Learning Centre for a year that ended while the child is at Raiz Global now
      await tx.execute(sql`create temp table many on commit drop as
        select n, gen_random_uuid() fam, gen_random_uuid() stu, gen_random_uuid() plan, gen_random_uuid() old
        from generate_series(1, ${N}) n`);
      await tx.execute(sql`insert into family (id) select fam from many`);
      await tx.execute(sql`insert into student (id, family_id, admission_no, full_name, dob, gender, status)
        select stu, fam, ${`${TAG}S-`} || n, 'Many Pupil ' || n, '2018-01-01', 'girl', 'active' from many`);
      await tx.execute(sql`insert into fee_plan (id, institution_id, academic_year_id, grade_id, admission_type, frozen_at,
          months_from, term_months)
        select plan, case when n % 3 = 0 then ${RZG}::uuid else ${RLC}::uuid end,
          case when n % 3 = 0 then ${YEAR_RZG}::uuid else ${YEAR}::uuid end,
          case when n % 3 = 0 then ${kg}::uuid else ${grade}::uuid end, 'new'::admission_type, now(), '2027-04-01'::date,
          '{7,480,3584}'::int[] from many
        union all select old, ${RLC}, ${OLD_YEAR}, ${grade}, 'new', now(), '2026-04-01', '{7,480,3584}' from many
          where n % 3 = 0`);
      await tx.execute(sql`insert into fee_plan_line (fee_plan_id, kind, label, charge_basis, amount, standard_amount, sort_order)
        select old, 'tuition'::fee_line_kind, 'Tuition fee', 'termly'::line_basis, 6800, 6800, 0 from many where n % 3 = 0`);
      await tx.execute(sql`insert into enrolment (student_id, academic_year_id, institution_id, program_id, grade_id,
          admission_type, admission_date, fee_plan_id, status, status_effective_date)
        select stu, case when n % 3 = 0 then ${YEAR_RZG}::uuid else ${YEAR}::uuid end,
          case when n % 3 = 0 then ${RZG}::uuid else ${RLC}::uuid end,
          case when n % 3 = 0 then ${BUDS}::uuid else ${JUNIOR}::uuid end,
          case when n % 3 = 0 then ${kg}::uuid else ${grade}::uuid end, 'new'::admission_type, '2027-04-01'::date, plan,
          'enrolled'::enrolment_status, null::date from many
        union all select stu, ${OLD_YEAR}, ${RLC}, ${JUNIOR}, ${grade}, 'new', '2026-04-01'::date, old, 'completed',
          '2027-03-31'::date from many where n % 3 = 0`);
    });
    await db().execute(sql`analyze family, guardian, student, enrolment, fee_plan, fee_plan_line, discount`);
  }, 60_000);
  afterAll(async () => {
    await db().transaction(async (tx) => {
      await tx.execute(sql`create temp table gone on commit drop as
        select fee_plan_id as id from enrolment where student_id in (${mine})`);
      await tx.execute(sql`create temp table who on commit drop as
        select id, family_id from student where admission_no like ${`${TAG}S-%`}`);
      await tx.execute(sql`delete from enrolment where student_id in (select id from who)`);
      await tx.execute(sql`delete from fee_plan_line where fee_plan_id in (select id from gone)`);
      await tx.execute(sql`delete from fee_plan where id in (select id from gone)`);
      await tx.execute(sql`delete from student where id in (select id from who)`);
      await tx.execute(sql`delete from family where id in (select family_id from who)`);
    });
  });

  it("the list comes in under a second, the owing ones among them", async () => {
    const start = performance.now();
    const all = await familiesOf(OFFICE[RLC]!);
    expect(performance.now() - start).toBeLessThan(1000);
    expect(all.filter((f) => f.children[0]!.name.startsWith("Many Pupil")).length).toBe(N);
  }, 30_000);
});
