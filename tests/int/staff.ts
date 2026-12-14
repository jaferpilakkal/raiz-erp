import { and, eq, inArray, or, sql } from "drizzle-orm";
import { db } from "@/lib/db/client";
import {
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
  staffExpiryMail,
  staffFile,
  staffLeave,
  staffMember,
  staffSalary,
  staffSalaryAllowance,
  staffWarning,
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

let made = 0;
/** A complete staff record's values: a fictional office assistant who joined long ago. */
export async function staffValues(
  institutionId: string,
  over: Partial<typeof staffMember.$inferInsert> = {},
): Promise<typeof staffMember.$inferInsert> {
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

/** A complete staff record with a salary from its first month: basic, then what Housing comes to. */
export async function testStaff(
  institutionId: string,
  over: Partial<typeof staffMember.$inferInsert> = {},
  [basic, housing] = [2200, 900],
): Promise<string> {
  const values = await staffValues(institutionId, over);
  const allowanceId = await listItem(institutionId, "allowance", "Housing");
  return withActor(SUPER, "test", async (tx) => {
    const [{ id }] = await tx.insert(staffMember).values(values).returning({ id: staffMember.id });
    const [salary] = await tx
      .insert(staffSalary)
      .values({ staffId: id, fromMonth: `${values.joinedOn!.slice(0, 7)}-01`, basic })
      .returning({ id: staffSalary.id });
    await tx.insert(staffSalaryAllowance).values({ salaryId: salary.id, allowanceId, amount: housing });
    return id;
  });
}

/** Everything HR wrote for the test institutions; before `cleanBooks`, which removes the institutions. */
export async function cleanStaff(institutionIds: string[]) {
  const ids = (
    await db()
      .select({ id: staffMember.id })
      .from(staffMember)
      .where(inArray(staffMember.institutionId, institutionIds))
  ).map((s) => s.id);
  if (!ids.length) return;
  await withActor(SUPER, "cleanup", async (tx) => {
    // as cleanBooks: a finalized month is insert-only by trigger, and the books name the person
    await tx.execute(sql`set local session_replication_role = replica`);
    const lines = tx.select({ id: salaryLine.id }).from(salaryLine).where(inArray(salaryLine.staffId, ids));
    const runs = tx
      .select({ id: salaryRun.id })
      .from(salaryRun)
      .where(inArray(salaryRun.institutionId, institutionIds));
    await tx
      .delete(emailSend)
      .where(or(inArray(emailSend.salaryLineId, lines), inArray(emailSend.institutionId, institutionIds)));
    await tx.delete(staffExpiryMail).where(inArray(staffExpiryMail.staffId, ids));
    await tx.delete(salaryPaid).where(inArray(salaryPaid.runId, runs));
    await tx.delete(salaryAdvancePart).where(inArray(salaryAdvancePart.lineId, lines));
    await tx.delete(salaryPart).where(inArray(salaryPart.lineId, lines));
    await tx.delete(salaryLine).where(inArray(salaryLine.staffId, ids));
    await tx.delete(salaryRun).where(inArray(salaryRun.institutionId, institutionIds));
    await tx.delete(salaryAdjustment).where(inArray(salaryAdjustment.staffId, ids));
    await tx.delete(salaryAdvance).where(inArray(salaryAdvance.staffId, ids));
    await tx.delete(staffLeave).where(inArray(staffLeave.staffId, ids));
    await tx.delete(appraisal).where(inArray(appraisal.staffId, ids));
    await tx.delete(staffWarning).where(inArray(staffWarning.staffId, ids));
    await tx.delete(staffFile).where(inArray(staffFile.staffId, ids));
    const salaries = tx.select({ id: staffSalary.id }).from(staffSalary).where(inArray(staffSalary.staffId, ids));
    await tx.delete(staffSalaryAllowance).where(inArray(staffSalaryAllowance.salaryId, salaries));
    await tx.delete(staffSalary).where(inArray(staffSalary.staffId, ids));
    await tx.delete(staffMember).where(inArray(staffMember.id, ids));
  });
}
