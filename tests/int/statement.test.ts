import "./setup";
import { rolesFor } from "./users";
import type { Role } from "@/lib/authz";
import { eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { aisha, frozenPlan } from "@/tests/factories";
import type { AuthUser } from "@/lib/authz";
import { db } from "@/lib/db/client";
import { termStatement } from "@/lib/db/statement";
import { discount, feePlan, feePlanLine, institution } from "@/lib/db/schema";
import { withActor } from "@/lib/db/with-actor";
import { computeFeePlan } from "@/lib/fees";
import { collectInput } from "@/lib/validators/collection";
import { collectPayment } from "@/lib/workflows/collection/collect";
import { areaId, gradeId, JUNIOR, RLC, YEAR } from "./forms";

// M14 task 8: the term statement (F4) on Aisha (Grade 7 re-registration, Robotics club, Baniyas transport), fictional.
const ADMIN_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const TAG = `m14stmt-${Date.now()}`;
const TODAY = "2028-01-10";
const as = (role: Role, institutionIds: string[]): AuthUser => ({
  id: ADMIN_ID,
  ...rolesFor(role, institutionIds),
  isActive: true,
  institutionIds,
});
const COLLECTOR = as("admission_officer", [RLC]);
const ELSEWHERE = as("accountant", [crypto.randomUUID()]);
const COORD = as("academic_coordinator", [RLC]);

const made: string[] = [];
let trn: string | null;
const setTrn = (t: string | null) =>
  withActor(ADMIN_ID, "test", (tx) => tx.update(institution).set({ trn: t }).where(eq(institution.id, RLC)));

async function pupil(label: string) {
  const plan = computeFeePlan(aisha);
  const g7 = await gradeId("GRADE-7");
  const baniyas = await areaId("Baniyas");
  const [fp] = await db()
    .insert(feePlan)
    .values({
      institutionId: RLC,
      academicYearId: YEAR,
      gradeId: g7,
      admissionType: "re_registration",
      ...frozenPlan(),
    })
    .returning();
  await db()
    .insert(feePlanLine)
    .values(
      plan.lines.map((l, i) => ({
        feePlanId: fp!.id,
        kind: l.kind === "tuition" || l.kind === "transport" ? l.kind : ("adhoc" as const),
        areaId: l.kind === "transport" ? baniyas : null,
        label: l.label,
        chargeBasis: l.basis,
        amount: l.amount,
        standardAmount: l.kind === "tuition" || l.kind === "transport" ? l.amount : null,
        sortOrder: i,
        monthMask: l.months,
        term: l.term ?? null,
      })),
    );
  await db()
    .insert(discount)
    .values(
      aisha.discounts!.map((d) => ({
        feePlanId: fp!.id,
        kind: d.kind,
        name: d.name,
        percent: d.percent,
        flatAmount: d.flat,
        createdBy: ADMIN_ID,
      })),
    );
  const [r] = await db().execute<{ id: string }>(sql`
    with s as (insert into student (admission_no, full_name, dob, gender, status)
      values (${`${TAG.toUpperCase()}-${label}`}, ${`${TAG} ${label}`}, '2015-01-01', 'girl', 'active') returning id)
    insert into enrolment (student_id, academic_year_id, institution_id, program_id, grade_id, admission_type,
      admission_date, fee_plan_id, status)
    select s.id, ${YEAR}, ${RLC}, ${JUNIOR}, ${g7}, 're_registration', '2027-04-01', ${fp!.id}, 'approved' from s returning id`);
  made.push(r!.id);
  return r!.id;
}
let id = "";
beforeAll(async () => {
  [{ trn }] = await db().select({ trn: institution.trn }).from(institution).where(eq(institution.id, RLC));
  await setTrn("100000000000003");
  await db().execute(sql`delete from number_counter where institution_id = ${RLC} and academic_year_id = ${YEAR}`);
  id = await pupil("A");
}, 60_000);

afterAll(async () => {
  await db().execute(sql`delete from number_counter where institution_id = ${RLC} and academic_year_id = ${YEAR}`);
  await setTrn(trn);
  if (!made.length) return;
  const mine = sql`(${sql.join(
    made.map((m) => sql`${m}::uuid`),
    sql`, `,
  )})`;
  await db().transaction(async (tx) => {
    await tx.execute(sql`set local session_replication_role = replica`); // money rows are insert-only
    await tx.execute(
      sql`delete from document_print where document_id in (select id from document where enrolment_id in ${mine})`,
    );
    await tx.execute(sql`delete from document where enrolment_id in ${mine}`);
    await tx.execute(sql`delete from term_entry where enrolment_id in ${mine}`);
    await tx.execute(sql`delete from payment where enrolment_id in ${mine}`);
    await tx.execute(sql`create temp table gone on commit drop as
      select student_id, fee_plan_id from enrolment where id in ${mine}`);
    await tx.execute(sql`delete from enrolment where id in ${mine}`);
    await tx.execute(sql`delete from student where id in (select student_id from gone)`);
    await tx.execute(sql`delete from fee_plan_line where fee_plan_id in (select fee_plan_id from gone)`);
    await tx.execute(sql`delete from discount where fee_plan_id in (select fee_plan_id from gone)`);
    await tx.execute(sql`delete from fee_plan where id in (select fee_plan_id from gone)`);
  });
});

describe("termStatement (plan M14 decision 10, F4)", () => {
  it("Aisha's Term 3 reads as F4: monthly lines with their months, the total, paid 0, pending the total", async () => {
    const s = await termStatement(COLLECTOR, id, 3, TODAY);
    expect(s).toMatchObject({
      term: 3,
      dueFrom: "2028-01-01",
      student: { admissionNo: `${TAG.toUpperCase()}-A`, grade: "GRADE-7" },
      lines: [
        { label: "Tuition fee (Jan–Mar)", value: "1,576" },
        { label: "Robotics club fee (Jan–Mar)", value: "150" },
        { label: "Transportation fee · Baniyas (Jan–Mar)", value: "990" },
      ],
      total: 2716,
      paid: 0,
      pending: 2716,
    });
    expect(s!.institution.name).toBeTruthy();
  });

  it("another term shows its own lines, and what is paid comes off the pending", async () => {
    const paid = await collectPayment(
      COLLECTOR,
      collectInput.parse({ enrolmentId: id, amount: 1000, mode: "pos", reference: "POS-1", receivedOn: TODAY }),
      TODAY,
      new Date(`${TODAY}T10:00:00+04:00`),
    );
    expect(paid).toMatchObject({ ok: true });
    const t1 = await termStatement(COLLECTOR, id, 1, TODAY);
    expect(t1).toMatchObject({ term: 1, dueFrom: "2027-04-01", paid: 1000 });
    expect(t1!.pending).toBe(t1!.total - 1000);
    expect(t1!.lines[0]!.label).toBe("Tuition fee (Apr–Jun)");
    expect((await termStatement(COLLECTOR, id, 3, TODAY))!.paid).toBe(0);
  });

  it("is null outside the user's scope, and for a user without fee.read", async () => {
    expect(await termStatement(ELSEWHERE, id, 3, TODAY)).toBeNull();
    expect(await termStatement(COORD, id, 3, TODAY)).toBeNull();
    expect(await termStatement(COLLECTOR, crypto.randomUUID(), 3, TODAY)).toBeNull();
  });
});
