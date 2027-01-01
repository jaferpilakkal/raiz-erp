import { eq, inArray, sql } from "drizzle-orm";
import type { AuthUser } from "@/lib/authz";
import { monthEnd } from "@/lib/books/dates";
import { cashDifference } from "@/lib/books/rules";
import { seenOf } from "@/lib/books/seen";
import { today } from "@/lib/db/applications";
import { db, type Tx } from "@/lib/db/client";
import {
  academicYear,
  area,
  bookAccount,
  bookParty,
  books,
  enrolment,
  feePlan,
  feePlanLine,
  institution,
  grade,
  program,
  student,
} from "@/lib/db/schema";
import { withActor } from "@/lib/db/with-actor";
import { computeFeePlan } from "@/lib/fees";
import type { TermMonths } from "@/lib/fees/terms";
import { collectInput } from "@/lib/validators/collection";
import { postEntry } from "@/lib/workflows/books/post";
import { collectPayment } from "@/lib/workflows/collection/collect";
import { monthsIn } from "@/lib/years";
import { frozenPlan } from "@/tests/factories";
import { gradeId } from "./forms";
import { rolesFor } from "./users";
import { newFamily } from "./family";

/** Demo Super Admin (seed). */
export const SUPER = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";

export type TestBooks = { id: string; account: Record<string, string> };

/** The fields of a list behind the switch as its page sends them now: with what its rows are at this moment. */
export async function opened(fields: Record<string, string>): Promise<Record<string, string>> {
  const ids = Object.keys(fields).flatMap((k) => (k.startsWith("name.") ? [k.slice(5)] : []));
  const rows = [
    ...(await db().select().from(bookAccount).where(inArray(bookAccount.id, ids))),
    ...(await db().select().from(bookParty).where(inArray(bookParty.id, ids))),
  ];
  return { seen: seenOf(rows), ...fields };
}

/** A throwaway institution with a Raiz Junior Scholar (Grades 3 and 7) and a Baniyas of its own, its accounts by key; its books started on `goLive`, or not. */
export async function testBooks(name: string, goLive: string | null): Promise<TestBooks> {
  const tag = `${name}${Date.now() % 1e6}`;
  return withActor(SUPER, "test", async (tx) => {
    const [{ id }] = await tx
      .insert(institution)
      .values({
        name: `Example ${tag}`,
        shortCode: tag,
        admissionNoFormat: `${tag}-A-{YYYY}-{NNN}`,
        receiptNoFormat: `${tag}-{YYYY}-{N}`,
        creditNoteFormat: `${tag}-CN-{YYYY}-{N}`,
        trn: "100000000000003",
      })
      .returning({ id: institution.id });
    const [own] = await tx
      .insert(program)
      .values({ institutionId: id, name: "Raiz Junior Scholar" })
      .returning({ id: program.id });
    await tx
      .insert(grade)
      .values([3, 7].map((n) => ({ institutionId: id, programId: own!.id, name: `GRADE-${n}`, sequence: n })));
    await tx.insert(area).values({ institutionId: id, name: "Baniyas" });
    if (goLive) await tx.insert(books).values({ institutionId: id, goLive, startedBy: SUPER });
    const rows = await tx.select().from(bookAccount).where(eq(bookAccount.institutionId, id));
    return { id, account: Object.fromEntries(rows.filter((r) => r.key).map((r) => [r.key, r.id])) };
  });
}

/** The institution's own year of that name (2027–2028 unless another is given), made when it has none: its id. */
export async function yearAt(
  institutionId: string,
  over: Partial<Omit<typeof academicYear.$inferInsert, "id" | "institutionId">> = {},
): Promise<string> {
  const y = { label: "2027-2028", startDate: "2027-04-01", endDate: "2028-03-31", ...over };
  // today's pattern as far as the year goes; a shorter year bills its first three months, one a term
  const n = monthsIn(y);
  const termMonths: TermMonths = n < 10 ? [1, 2, 4] : [7, 480, 3584 & (2 ** n - 1)];
  const [made] = await withActor(SUPER, "test", (tx) =>
    tx
      .insert(academicYear)
      .values({ termMonths, ...y, institutionId })
      .onConflictDoUpdate({ target: [academicYear.institutionId, academicYear.label], set: { label: y.label } })
      .returning({ id: academicYear.id }),
  );
  return made!.id;
}

/** A Grade 7 pupil who owes 9,000 of tuition, by term 2,700, 3,600 and 2,700 (30/40/30), all year: the enrolment's id. */
export async function pupil(institutionId: string, name?: string, yearId?: string): Promise<string> {
  const tuition = { annualNew: 9000, annualRereg: 9000 };
  const academicYearId = yearId ?? (await yearAt(institutionId));
  const [year] = await db()
    .select({ startDate: academicYear.startDate, termMonths: academicYear.termMonths })
    .from(academicYear)
    .where(eq(academicYear.id, academicYearId));
  const plan = computeFeePlan({
    year: year!,
    structure: { tuition, feeTypes: [] },
    admissionType: "re_registration",
    transport: null,
  });
  const at = {
    institutionId,
    academicYearId,
    gradeId: await gradeId("GRADE-7", institutionId),
    admissionType: "re_registration" as const,
  };
  return withActor(SUPER, "test", async (tx) => {
    const [fp] = await tx
      .insert(feePlan)
      .values({ ...at, ...frozenPlan(year) })
      .returning({ id: feePlan.id });
    await tx.insert(feePlanLine).values(
      plan.lines.map((l, i) => ({
        feePlanId: fp.id,
        kind: "tuition" as const,
        label: l.label,
        chargeBasis: l.basis,
        amount: l.amount,
        standardAmount: l.amount,
        sortOrder: i,
        monthMask: l.months,
        term: l.term ?? null,
      })),
    );
    const no = `BOOKS-${crypto.randomUUID().slice(0, 13).toUpperCase()}`;
    const [s] = await tx
      .insert(student)
      .values({
        familyId: await newFamily({}, tx),
        admissionNo: no,
        fullName: name ?? `Example ${no}`,
        dob: "2015-01-01",
        gender: "girl",
        status: "active",
      })
      .returning({ id: student.id });
    const [e] = await tx
      .insert(enrolment)
      .values({
        ...at,
        studentId: s.id,
        programId: sql`(select program_id from grade where id = ${at.gradeId})`,
        admissionDate: year!.startDate,
        feePlanId: fp.id,
        status: "approved",
      })
      .returning({ id: enrolment.id });
    return e.id;
  });
}

/** Brings the pupil's tuition down, so that what they paid is overpaid. */
export const lowerTuition = (enrolmentId: string, amount: number) =>
  withActor(SUPER, "test", (tx) =>
    tx.execute(sql`update fee_plan_line set amount = ${amount}, is_overridden = true where kind = 'tuition'
      and fee_plan_id = (select fee_plan_id from enrolment where id = ${enrolmentId})`),
  );

/** Deletes the institutions' books, pupils and payments; money rows are insert-only by trigger, so with the triggers off. */
export async function cleanBooks(ids: string[]) {
  const of = inArray(sql`institution_id`, ids);
  const pupils = sql`(select id from enrolment where ${of})`;
  await db().transaction(async (tx) => {
    await tx.execute(sql`set local session_replication_role = replica`);
    // a login the books named and a class teacher's name: persons with no staff record
    const people = await tx.execute<{
      id: string;
    }>(sql`select staff_id as id from book_party where ${of} and staff_id is not null
      union select staff_id from staff_employment where ${of}`);
    for (const t of [
      "receipt_flag",
      "book_set_aside",
      "day_count",
      "bank_match_line",
      "bank_match",
      "day_close_box",
      "day_close_collector",
      "book_line",
      "book_entry_check",
      "vat_settled_month",
      "book_entry",
      "book_item",
      "book_party",
      "staff_employment",
      "day_close",
      "month_close",
      "books",
      "hr_setting",
      "holiday",
      "hr_list_item",
      "book_account",
    ])
      // prettier-ignore
      await tx.execute(sql`delete from ${sql.identifier(t)} where ${of}`);
    for (const { id } of people)
      await tx.execute(sql`delete from staff_member where id = ${id}
        and not exists (select 1 from staff_employment where staff_id = ${id})`);
    await tx.execute(sql`delete from unlock_event where ${inArray(sql`record_id`, ids)}`);
    await tx.execute(sql`delete from document where enrolment_id in ${pupils}`);
    await tx.execute(sql`delete from term_entry where enrolment_id in ${pupils}`);
    await tx.execute(sql`delete from student where id in (select student_id from enrolment where ${of})`);
    await tx.execute(sql`delete from fee_plan_line where fee_plan_id in (select id from fee_plan where ${of})`);
    await tx.execute(sql`delete from next_grade where ${of} or next_grade_id in (select id from grade where ${of})`);
    for (const t of [
      "refund",
      "payment",
      "number_counter",
      "issued_number",
      "enrolment",
      "fee_plan",
      "application",
      "division",
      "academic_year",
      "grade",
      "program",
      "area",
    ])
      await tx.execute(sql`delete from ${sql.identifier(t)} where ${of}`);
    await tx.delete(institution).where(inArray(institution.id, ids));
  });
}

/** The Super Admin as the workflows take them. */
export const ADMIN: AuthUser = { id: SUPER, ...rolesFor("super_admin", []), isActive: true, institutionIds: [] };
/** Dates count back from the machine's, since a cancel is dated by the database's clock. */
export const TODAY = today();
export const ago = (days: number) => new Date(Date.parse(TODAY) - days * 86_400_000).toISOString().slice(0, 10);

/** A fee payment through the real workflow. */
export const pay = (enrolmentId: string, amount: number, receivedOn = TODAY, mode = "cash") =>
  collectPayment(
    ADMIN,
    collectInput.parse({
      enrolmentId,
      amount,
      mode,
      reference: mode === "cash" ? "" : "REF-1",
      note: mode === "other" ? "Example voucher" : "",
      receivedOn,
    }),
    TODAY,
  );
export async function paid(...args: Parameters<typeof pay>) {
  const r = await pay(...args);
  if (!r.ok) throw new Error(r.code);
  return r;
}

export type Row = { kind: string; day: string; late: boolean; lines: Record<string, number> };
/** Every entry of the institution in the order it counts, its lines in AED by account key or name. */
export async function entries(institutionId: string): Promise<Row[]> {
  return db().execute<Row>(sql`
    select e.kind, e.entry_date::text as day, e.late, jsonb_object_agg(coalesce(a.key, a.name), l.aed) as lines
    from book_entry e
      join (select entry_id, account_id, sum(amount_fils) / 100.0 as aed from book_line group by 1, 2) l on l.entry_id = e.id
      join book_account a on a.id = l.account_id
    where e.institution_id = ${institutionId} group by e.id order by e.entry_date, e.created_at, e.kind`);
}
/** An account's balance in AED. */
export const balance = async (b: TestBooks, key: string) =>
  Number(
    (
      await db().execute<{ aed: string | null }>(
        sql`select sum(amount_fils) / 100.0 as aed from book_line where account_id = ${b.account[key]}`,
      )
    )[0].aed ?? 0,
  );
/** Every day still open up to `last`, in order; one the machine has not come to is closed as it begins. */
const closeDaysTo = (tx: Tx, b: TestBooks, last: string) =>
  tx.execute(sql`insert into day_close (institution_id, day, closed_by, closed_at)
    select b.institution_id, d::date, ${SUPER}::uuid, greatest(now(), d at time zone 'Asia/Dubai')
    from books b, generate_series(
      coalesce((select max(day) + 1 from day_close where institution_id = b.institution_id), b.go_live)::timestamp,
      ${last}::timestamp, interval '1 day') d
    where b.institution_id = ${b.id} order by d`);
/** Closes every month still open up to this one, written as "2027-09", with its days, without what A8 waits for. */
export const closeMonthOf = (b: TestBooks, month: string) =>
  withActor(SUPER, "test", async (tx) => {
    await closeDaysTo(tx, b, monthEnd(month));
    await tx.execute(sql`insert into month_close (institution_id, month, closed_by, closed_at)
      select b.institution_id, m::date, ${SUPER}::uuid, greatest(now(), (m + interval '1 month') at time zone 'Asia/Dubai')
      from books b, generate_series(
        coalesce((select max(month) + interval '1 month' from month_close where institution_id = b.institution_id),
          date_trunc('month', b.go_live::timestamp)),
        ${`${month}-01`}::timestamp, interval '1 month') m
      where b.institution_id = ${b.id} order by m`);
  });
/** Closes the days to this one as A4 does: the difference of its count as its own entry, then the days. */
export const close = (b: TestBooks, day: string, difference = 0) =>
  withActor(SUPER, "test", async (tx) => {
    if (difference)
      await postEntry(
        tx,
        { institutionId: b.id, kind: "cash_difference", entryDate: day, what: "Cash difference", createdBy: SUPER },
        cashDifference({ key: "cash" }, difference, `Cash difference, ${day}`),
      );
    await closeDaysTo(tx, b, day);
  });
