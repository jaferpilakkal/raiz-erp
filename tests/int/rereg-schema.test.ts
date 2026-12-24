import "./setup";
import { randomUUID } from "node:crypto";
import { eq, inArray, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db/client";
import { academicYear, application, emailSend, enrolment, reRegistration } from "@/lib/db/schema";
import { broken, fixtures, OFFICER, RLC, YEAR } from "./forms";

// Stage 5 task 3.1: what the database holds re-registration to (s5_rereg).
const f = fixtures(`s5rs-${Date.now()}`);
const copies: string[] = [];
let student: string;
let place: string;
let form: typeof application.$inferSelect;

/** Another form like the test's, with these changes. */
const copy = (over: Partial<typeof application.$inferInsert>) => {
  const id = randomUUID();
  copies.push(id);
  return db()
    .insert(application)
    .values({ ...form, reference: `S5RS-${id}`, ...over, id }); // a reference is one form's
};
const rows = () => db().select().from(reRegistration).where(eq(reRegistration.studentId, student));
const set = (over: Partial<typeof reRegistration.$inferInsert>) =>
  db().update(reRegistration).set(over).where(eq(reRegistration.studentId, student));
const row = () => ({ studentId: student, enrolmentId: place, academicYearId: YEAR, institutionId: RLC });

beforeAll(async () => {
  await f.elder();
  student = f.students[0]!;
  [{ id: place }] = await db().select({ id: enrolment.id }).from(enrolment).where(eq(enrolment.studentId, student));
  const id = await f.submit();
  [form] = await db().select().from(application).where(eq(application.id, id));
});
afterAll(async () => {
  await db().delete(reRegistration).where(eq(reRegistration.studentId, student));
  if (copies.length) await db().delete(application).where(inArray(application.id, copies));
  await f.cleanup();
});

describe("re-registration in the database", () => {
  it("asks a form for the previous school unless it names a child, one waiting a child and year", async () => {
    const bare = { previousSchool: null, completedClass: null };
    expect(await broken(copy(bare))).toBe("application_previous_school");
    expect(await broken(copy({ ...bare, studentId: student }))).toBe("");
    expect(await broken(copy({ ...bare, studentId: student }))).toBe("application_open_rereg");
  });

  it("has one row a child and year", async () => {
    await db().insert(reRegistration).values(row());
    expect(await broken(db().insert(reRegistration).values(row()))).toBe("re_registration_student_year");
    expect(await rows()).toHaveLength(1);
  });

  it("holds an answer's facts together, a reason with not coming back alone, and a form to re-register", async () => {
    const facts = { answeredBy: OFFICER, answeredAt: new Date() };
    const gone = { answer: "not_coming_back" as const, reason: "Moving away" };
    expect(await broken(set(gone))).toBe("re_registration_answered");
    expect(await broken(set(facts))).toBe("re_registration_answered");
    expect(await broken(set({ ...facts, answer: "not_coming_back" }))).toBe("re_registration_reason");
    expect(await broken(set({ reason: "No answer" }))).toBe("re_registration_reason");
    expect(await broken(set({ ...facts, answer: "re_register" }))).toBe("re_registration_form");
    expect(await broken(set({ ...facts, answer: "re_register", applicationId: copies[1] }))).toBe("");
    expect(await broken(set({ ...facts, ...gone }))).toBe("");
  });

  it("has a window's two dates both or none, and in order", async () => {
    const year = (over: Partial<typeof academicYear.$inferInsert>) =>
      db().update(academicYear).set(over).where(eq(academicYear.id, YEAR));
    for (const over of [
      { reregOpens: "2027-01-10" },
      { reregOpens: "2027-02-10", reregCloses: "2027-01-10" },
      { reregOpenedAt: new Date() },
    ])
      expect(await broken(year(over)), JSON.stringify(over)).toBe("academic_year_rereg");
    expect(await broken(year({ reregOpens: "2027-01-10", reregCloses: "2027-01-10" }))).toBe("");
    await year({ reregOpens: null, reregCloses: null });
  });

  it("refuses a question's mail that names no family", async () => {
    const mail = db()
      .insert(emailSend)
      .values({ kind: "rereg_open", toAddress: "someone@example.com", status: "sent" });
    expect(await broken(mail)).toBe("email_send_family");
  });

  it("is audited, with row level security on and nothing granted to anon or authenticated", async () => {
    const [r] = await db().execute<{ any: boolean; rls: boolean; audited: boolean }>(sql`select
      has_table_privilege('anon', 'public.re_registration', 'select, insert, update, delete, truncate')
        or has_table_privilege('authenticated', 'public.re_registration', 'select, insert, update, delete, truncate') as any,
      (select relrowsecurity from pg_class where oid = 'public.re_registration'::regclass) as rls,
      exists (select 1 from pg_trigger where tgname = 'audit_re_registration') as audited`);
    expect(r).toEqual({ any: false, rls: true, audited: true });
  });
});
