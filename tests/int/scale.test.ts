import "./setup";
import { rolesFor } from "./users";
import { sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { AuthUser } from "@/lib/authz";
import { listApplications } from "@/lib/db/applications";
import { dashboardData } from "@/lib/db/dashboard";
import { db } from "@/lib/db/client";
import { divisionScreen } from "@/lib/db/divisions";
import { studentsList } from "@/lib/db/students";
import { areaId, gradeId, JUNIOR, RLC, YEAR, YEARS } from "./forms";

// Roadmap M9a: the lists stay quick at 1,000 forms. Fictional rows written straight in SQL (the workflows have their
// own tests), every one approved with a student, a frozen plan and an enrolment, then deleted again.
const N = 1000;
const TAG = `m9scale-${Date.now()}`;
const ADMIN: AuthUser = {
  id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
  ...rolesFor("super_admin", []),
  isActive: true,
  institutionIds: [],
};
const COORD: AuthUser = {
  id: "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
  ...rolesFor("academic_coordinator", [RLC]),
  isActive: true,
  institutionIds: [RLC],
};
const mine = sql`select id from application where reference like ${`${TAG}-%`}`;
let g7 = "";

beforeAll(async () => {
  g7 = await gradeId("GRADE-7");
  const baniyas = await areaId("Baniyas");
  const no = sql`upper(${TAG}) || '-' || n`;
  await db().transaction(async (tx) => {
    await tx.execute(sql`create temp table scale on commit drop as
      select n, gen_random_uuid() app, gen_random_uuid() stu, gen_random_uuid() plan from generate_series(1, ${N}) n`);
    await tx.execute(sql`insert into fee_plan (id, institution_id, academic_year_id, grade_id, admission_type, frozen_at, months_from,
        term_months)
      select plan, ${RLC}, ${YEAR}, ${g7}, 'new', now(), '2027-04-01', '{7,480,3584}' from scale`);
    await tx.execute(sql`insert into fee_plan_line (fee_plan_id, kind, label, charge_basis, term, amount, standard_amount, sort_order)
      select plan, 'tuition'::fee_line_kind, 'Tuition fee', 'termly'::line_basis, null::smallint, 6800, 6800, 0 from scale
      union all select plan, 'adhoc', 'Trip', 'one_time', 1, 150, null, 1 from scale where n % 3 = 0`);
    await tx.execute(sql`insert into discount (fee_plan_id, kind, name, percent, flat_amount, created_by)
      select plan, 'officer', 'Staff child', 5, 0, ${ADMIN.id} from scale where n % 4 = 0`);
    await tx.execute(sql`insert into application (id, reference, academic_year_id, institution_id, program_id, grade_id,
        admission_type, source, status, student_name, dob, gender, nationality_state, email, mobile, previous_school,
        completed_class, medical_info, area_id, villa_details, transport_opt_in, sibling_claimed, father_name,
        admission_no, admission_date, fee_plan_id, submitted_at)
      select app, ${TAG} || '-' || n, ${YEAR}, ${RLC}, ${JUNIOR}, ${g7}, 'new', 'manual', 'approved',
        'Scale Pupil ' || n, '2015-01-01', 'girl', 'Fictional', 'parent@example.com', '+971 50 000 0000', 'NIL', 'NIL',
        'NIL', ${baniyas}, 'Villa 1', false, false, 'Fictional Father', ${no}, '2026-11-18', plan,
        now() - n * interval '1 minute'
      from scale`);
    await tx.execute(sql`insert into family (id) select stu from scale`);
    await tx.execute(sql`insert into student (id, family_id, admission_no, full_name, dob, gender, status, created_from_application_id)
      select stu, stu, ${no}, 'Scale Pupil ' || n, '2015-01-01', 'girl', 'active', app from scale`);
    await tx.execute(sql`insert into enrolment (student_id, academic_year_id, institution_id, program_id, grade_id,
        application_id, admission_type, admission_date, fee_plan_id, status)
      select stu, ${YEAR}, ${RLC}, ${JUNIOR}, ${g7}, app, 'new', '2026-11-18', plan, 'approved' from scale`);
  });
  // a thousand rows at once, planned with the statistics of a nearly empty table, made the submissions list take 1.5 s in CI;
  // in use Postgres refreshes them as rows arrive
  await db().execute(sql`analyze application, student, enrolment, fee_plan, fee_plan_line, discount`);
}, 60_000);

afterAll(async () => {
  await db().transaction(async (tx) => {
    const plans = sql`select fee_plan_id from application where id in (${mine})`;
    await tx.execute(sql`delete from enrolment where application_id in (${mine})`);
    await tx.execute(sql`delete from student where created_from_application_id in (${mine})`);
    await tx.execute(sql`create temp table gone on commit drop as ${plans}`);
    await tx.execute(sql`delete from application where id in (${mine})`);
    await tx.execute(sql`delete from discount where fee_plan_id in (select fee_plan_id from gone)`);
    await tx.execute(sql`delete from fee_plan_line where fee_plan_id in (select fee_plan_id from gone)`);
    await tx.execute(sql`delete from fee_plan where id in (select fee_plan_id from gone)`);
  });
});

/** Milliseconds of one call, after one call to warm the connection and the query plans. */
async function timed<T>(read: () => Promise<T>) {
  await read();
  const start = performance.now();
  const out = await read();
  return { ms: Math.round(performance.now() - start), out };
}

describe("the lists at 1,000 forms (roadmap M9a)", () => {
  it("dashboard, submissions, the division queue and the students list each read in under a second", async () => {
    const dashboard = await timed(() => dashboardData(ADMIN));
    const submissions = await timed(() => listApplications(ADMIN, { q: TAG }));
    const queue = await timed(() => divisionScreen(COORD, { institutionId: RLC, gradeId: g7 }));
    const students = await timed(() => studentsList(ADMIN, { yearIds: YEARS, q: "Scale Pupil" }));
    console.log(
      `M9a lists at ${N} forms (ms): dashboard ${dashboard.ms}, submissions ${submissions.ms}, division queue ${queue.ms}, students ${students.ms}`,
    );
    expect(dashboard.out!.counts.approved).toBeGreaterThanOrEqual(N);
    expect(submissions.out.length).toBe(N);
    expect(queue.out.queue.length).toBeGreaterThanOrEqual(N);
    expect(students.out.length).toBe(N);
    expect(students.out.filter((r) => r.feeHint === "discount · differs from standard").length).toBe(83); // n % 12
    for (const t of [dashboard, submissions, queue, students]) expect(t.ms).toBeLessThan(1000);
  });
});
