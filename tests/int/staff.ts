import { and, eq, inArray, or, sql } from "drizzle-orm";
import { db, type Tx } from "@/lib/db/client";
import {
  actingClassTeacher,
  appraisal,
  emailSend,
  hrListItem,
  salaryAdjustment,
  salaryAdvance,
  salaryAdvancePart,
  salaryLine,
  salaryPaid,
  salaryPart,
  salaryRun,
  staffEmployment,
  staffExpiryMail,
  staffFile,
  staffLeave,
  staffAccess,
  staffMember,
  staffSalary,
  staffSalaryAllowance,
  staffWarning,
  teacherRemark,
  userProfile,
} from "@/lib/db/schema";
import { withActor } from "@/lib/db/with-actor";
import { uaeIban } from "@/lib/validators/masters";
import { SUPER } from "./books";

/** Fictional IBANs whose check digits fit, as many as a test needs. */
export const iban = (n: number) =>
  Array.from(
    { length: 98 },
    (_, check) => `AE${String(check + 1).padStart(2, "0")}${String(n).padStart(19, "0")}`,
  ).find((v) => uaeIban.safeParse(v).success)!;

/** One line of an institution's short list, by its name. */
export async function listItem(
  institutionId: string,
  kind: typeof hrListItem.$inferSelect.kind,
  name: string,
): Promise<string> {
  const [item] = await db()
    .select({ id: hrListItem.id })
    .from(hrListItem)
    .where(and(eq(hrListItem.institutionId, institutionId), eq(hrListItem.kind, kind), eq(hrListItem.name, name)));
  return item.id;
}

/** A person and one employment of theirs in one object, as H4's form has them. */
export type StaffValues = Omit<typeof staffMember.$inferInsert, "id"> &
  Omit<typeof staffEmployment.$inferInsert, "id" | "staffId">;

let made = 0;
/** A complete staff record's values: a fictional office assistant who joined long ago. */
export async function staffValues(institutionId: string, over: Partial<StaffValues> = {}): Promise<StaffValues> {
  return {
    institutionId,
    fullName: "Khadija Example",
    dob: "1996-06-09",
    gender: "female",
    nationality: "Indian",
    mobile: "+971500000002",
    emergencyMobile: "+971500000003",
    jobTitleId: await listItem(institutionId, "job_title", "Office assistant"),
    departmentId: await listItem(institutionId, "department", "Office"),
    joinedOn: "2025-01-15",
    bank: "Example Bank",
    iban: iban(++made),
    ...over,
  };
}

/** The person and the employment, written down; the employment's id. */
export async function insertStaff(tx: Tx, values: StaffValues): Promise<string> {
  const { institutionId, isActive, jobTitleId, departmentId, joinedOn, contractType, probationEnds, contractEnds, ministryNo, lastDay, leavingReason, ...person } = values; // prettier-ignore
  const job = { institutionId, isActive, jobTitleId, departmentId, joinedOn, contractType, probationEnds, contractEnds, ministryNo, lastDay, leavingReason }; // prettier-ignore
  const [{ id: staffId }] = await tx.insert(staffMember).values(person).returning({ id: staffMember.id });
  const [{ id }] = await tx
    .insert(staffEmployment)
    .values({ staffId, ...job })
    .returning({ id: staffEmployment.id });
  return id;
}

/** The person of an employment. */
export const personOf = async (employmentId: string, q: Tx | ReturnType<typeof db> = db()): Promise<string> =>
  (await q.select({ id: staffEmployment.staffId }).from(staffEmployment).where(eq(staffEmployment.id, employmentId)))[0]
    .id;

/**
 * A person with a login who holds the Teacher role at the institutions given (the first is where they are employed):
 * who may be a class teacher (stage 2, decision 15). Before HR has started, so the person is a bare name with a login.
 * Remove the logins with `dropLogins` first, then the people.
 */
export async function teacherAt(fullName: string, ...institutionIds: string[]) {
  const userId = crypto.randomUUID();
  await db().execute(
    sql`insert into auth.users (id, email, aud, role) values (${userId}, ${`${userId}@example.test`}, 'authenticated', 'authenticated')`,
  );
  const person = await withActor(SUPER, "test", async (tx) => {
    await tx.insert(userProfile).values({ userId, fullName });
    const id = await personOf(await insertStaff(tx, { institutionId: institutionIds[0], fullName }), tx);
    await tx.update(staffMember).set({ userId }).where(eq(staffMember.id, id));
    for (const institutionId of institutionIds)
      await tx.insert(staffAccess).values({ userId, institutionId, role: "teacher" });
    return id;
  });
  return { person, userId };
}

/** The logins `teacherAt` made, with their roles. */
export const dropLogins = (userIds: string[]) =>
  userIds.length ? db().execute(sql`delete from auth.users where id in (${sql.join(userIds.map((u) => sql`${u}`), sql`, `)})`) : undefined; // prettier-ignore

/** An employment of this person at an institution, as an office assistant there. */
export async function employ(
  tx: Tx,
  staffId: string,
  institutionId: string,
  dates: Pick<typeof staffEmployment.$inferInsert, "joinedOn" | "lastDay" | "leavingReason" | "isActive">,
): Promise<string> {
  const jobTitleId = await listItem(institutionId, "job_title", "Office assistant");
  const departmentId = await listItem(institutionId, "department", "Office");
  const [{ id }] = await tx
    .insert(staffEmployment)
    .values({ staffId, institutionId, jobTitleId, departmentId, ...dates })
    .returning({ id: staffEmployment.id });
  return id;
}

/** A document as H3 keeps it: the person's, a visa and a work permit of this employment. */
export async function addFile(
  tx: Tx,
  id: string,
  file: Omit<typeof staffFile.$inferInsert, "staffId" | "employmentId">,
) {
  const employmentId = file.kind === "visa" || file.kind === "work_permit" ? id : null;
  await tx.insert(staffFile).values({ staffId: await personOf(id, tx), employmentId, ...file });
}

/**
 * A complete staff record with a salary from its first month: basic, then what Housing comes to. Everybody worked here
 * once before, so whatever reads a person where it means this employment, or the other way round, finds the wrong rows.
 */
export async function testStaff(
  institutionId: string,
  over: Partial<StaffValues> = {},
  [basic, housing] = [2200, 900],
): Promise<string> {
  const values = await staffValues(institutionId, over);
  const allowanceId = await listItem(institutionId, "allowance", "Housing");
  return withActor(SUPER, "test", async (tx) => {
    const id = await insertStaff(tx, values);
    const before = { joinedOn: "2020-01-06", lastDay: "2020-06-30", leavingReason: "contract_ended" as const };
    await employ(tx, await personOf(id, tx), institutionId, { ...before, isActive: false });
    const [salary] = await tx
      .insert(staffSalary)
      .values({ employmentId: id, fromMonth: `${values.joinedOn!.slice(0, 7)}-01`, basic })
      .returning({ id: staffSalary.id });
    await tx.insert(staffSalaryAllowance).values({ salaryId: salary.id, allowanceId, amount: housing });
    return id;
  });
}

/** Everything HR wrote for the test institutions; before `cleanBooks`, which removes the institutions. */
export async function cleanStaff(institutionIds: string[]) {
  const people = db()
    .select({ id: staffEmployment.staffId })
    .from(staffEmployment)
    .where(inArray(staffEmployment.institutionId, institutionIds));
  const of = await db().select().from(staffEmployment).where(inArray(staffEmployment.staffId, people));
  if (!of.length) return;
  const [ids, persons] = [of.map((e) => e.id), of.map((e) => e.staffId)];
  await withActor(SUPER, "cleanup", async (tx) => {
    // as cleanBooks: a finalized month is insert-only by trigger, and the books name the person
    await tx.execute(sql`set local session_replication_role = replica`);
    const lines = tx.select({ id: salaryLine.id }).from(salaryLine).where(inArray(salaryLine.employmentId, ids));
    const runs = tx
      .select({ id: salaryRun.id })
      .from(salaryRun)
      .where(inArray(salaryRun.institutionId, institutionIds));
    await tx
      .delete(emailSend)
      .where(or(inArray(emailSend.salaryLineId, lines), inArray(emailSend.institutionId, institutionIds)));
    await tx.delete(staffExpiryMail).where(inArray(staffExpiryMail.employmentId, ids));
    await tx.delete(salaryPaid).where(inArray(salaryPaid.runId, runs));
    await tx.delete(salaryAdvancePart).where(inArray(salaryAdvancePart.lineId, lines));
    await tx.delete(salaryPart).where(inArray(salaryPart.lineId, lines));
    await tx.delete(salaryLine).where(inArray(salaryLine.employmentId, ids));
    await tx.delete(salaryRun).where(inArray(salaryRun.institutionId, institutionIds));
    await tx.delete(salaryAdjustment).where(inArray(salaryAdjustment.employmentId, ids));
    await tx.delete(salaryAdvance).where(inArray(salaryAdvance.employmentId, ids));
    await tx.delete(actingClassTeacher).where(inArray(actingClassTeacher.institutionId, institutionIds));
    await tx.delete(teacherRemark).where(inArray(teacherRemark.staffId, persons));
    await tx.delete(staffLeave).where(inArray(staffLeave.employmentId, ids));
    await tx.delete(appraisal).where(inArray(appraisal.employmentId, ids));
    await tx.delete(staffWarning).where(inArray(staffWarning.employmentId, ids));
    await tx.delete(staffFile).where(inArray(staffFile.staffId, persons));
    const salaries = tx.select({ id: staffSalary.id }).from(staffSalary).where(inArray(staffSalary.employmentId, ids));
    await tx.delete(staffSalaryAllowance).where(inArray(staffSalaryAllowance.salaryId, salaries));
    await tx.delete(staffSalary).where(inArray(staffSalary.employmentId, ids));
    await tx.delete(staffEmployment).where(inArray(staffEmployment.id, ids));
    await tx.delete(staffMember).where(inArray(staffMember.id, persons));
  });
}
