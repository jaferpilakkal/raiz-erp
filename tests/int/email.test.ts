import "./setup";
import { readFileSync } from "node:fs";
import { rolesFor } from "./users";
import { asc, eq, inArray, sql } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { daniel, frozenPlan, ten } from "@/tests/factories";
import type { AuthUser, Role } from "@/lib/authz";
import { today } from "@/lib/db/applications";
import { db } from "@/lib/db/client";
import { collectionList } from "@/lib/db/collection";
import { lastSends } from "@/lib/db/email";
import {
  changeLog,
  circular,
  document,
  documentPrint,
  emailSend,
  enrolment,
  familyLogin,
  familyRequest,
  feePlan,
  feePlanLine,
  guardian,
  institution,
  leaveRequest,
  onlinePayment,
  transportRequest,
  payment,
  refundRequest,
  staffEmployment,
  student,
  staffMember,
} from "@/lib/db/schema";
import { withActor } from "@/lib/db/with-actor";
import { useTransport } from "@/lib/email/mailer";
import { computeFeePlan } from "@/lib/fees";
import { cancelInput, collectInput, refundInput } from "@/lib/validators/collection";
import { approveApplication } from "@/lib/workflows/approve";
import { collectPayment } from "@/lib/workflows/collection/collect";
import { cancelReceipt, refundOverpaid } from "@/lib/workflows/collection/money";
import { feeReminders, sendEmail } from "@/lib/workflows/email";
import { sendMonthReminders } from "@/lib/workflows/family/reminders";
import { postCircular } from "@/lib/workflows/teachers/circulars";
import { familyOf } from "./family";
import { areaId, broken, BUDS, code, fixtures, gradeId, OFFICER, OLD_YEARS, RLC, row, RZG, YEAR, YEAR_RZG, YEARS } from "./forms"; // prettier-ignore
import { busMonths, clearNumbers, insertPayment, owedBefore } from "./money";
import { insertStaff, personOf, staffValues } from "./staff";

// The owner's changes of 8 Dec 2026, PR 5 (plan changes-8dec tasks 19 and 20): every mail, with a stub transport.
// Per kind: who it goes to, what is attached, the row in `email_send`; a refused send leaves the save in place.
// Storage in memory, as in the documents tests (CI's check job has no Storage key).
vi.mock("@/lib/auth/supabase", async (real) => ({
  ...(await real<typeof import("@/lib/auth/supabase")>()),
  supabaseAdmin: () => ({
    storage: { from: () => ({ download: async () => ({ data: null, error: new Error("none") }) }) },
  }),
}));

const ADMIN_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const TAG = `mail-${Date.now()}`;
const TODAY = "2027-11-15";
const NOW = new Date("2027-11-15T10:00:00+04:00");
const as = (role: Role, institutionIds: string[]): AuthUser => ({
  id: ADMIN_ID,
  ...rolesFor(role, institutionIds),
  isActive: true,
  institutionIds,
});
const COLLECTOR = as("admission_officer", [RZG]);
const SUPER = as("super_admin", []);
const PARENT = `family.${TAG}@example.com`; // the form's required Email ID, the student's own after approval
const FATHER = `father.${TAG}@example.com`; // on file, never written to (Q33)
const MOTHER = `mother.${TAG}@example.com`;

type Taken = {
  from: { name: string; address: string };
  to: string;
  subject: string;
  text: string;
  attachments?: { filename: string; content: Buffer }[];
};
const taken: Taken[] = [];
let refuse: (to: string) => boolean = () => false;
const stub = {
  sendMail: async (mail: object) => {
    const m = mail as Taken;
    if (refuse(m.to)) throw new Error("550 mailbox unavailable");
    taken.push(m);
  },
};

const f = fixtures(TAG);
const made: string[] = []; // the money pupils' enrolments (Raiz Global)
let trn: string | null = null;
const names = new Map<string, string>();

/**
 * Daniel (KG-1 new, Al Wathba; terms 3,840 · 3,920 · 2,940) at Raiz Global: `emails` are the student's own (the
 * form's Email ID) and the mother's; the father is on file with his address, which is never written to (Q33).
 */
async function pupil(label: string, emails: (string | null)[] = [PARENT, MOTHER]) {
  const grade = await gradeId("KG-1");
  const plan = computeFeePlan(daniel);
  const [fp] = await db()
    .insert(feePlan)
    .values({
      institutionId: RZG,
      academicYearId: YEAR_RZG,
      gradeId: grade,
      admissionType: "new",
      ...frozenPlan(),
    })
    .returning();
  const home = await areaId("Al Wathba", RZG);
  await db()
    .insert(feePlanLine)
    .values(
      plan.lines.map((l, i) => ({
        feePlanId: fp!.id,
        kind: l.kind === "tuition" || l.kind === "transport" ? l.kind : ("adhoc" as const),
        areaId: l.kind === "transport" ? home : null,
        label: l.label,
        chargeBasis: l.basis,
        amount: l.amount,
        standardAmount: l.kind === "tuition" || l.kind === "transport" ? l.amount : null,
        sortOrder: i,
        monthMask: l.months,
        term: l.term ?? null,
      })),
    );
  // pupils with one email are one family, as brothers and sisters are
  const [r] = await db().execute<{ id: string; family: string }>(sql`
    with f as (insert into family (login_email) values (${emails[0] ?? null})
      on conflict (login_email) do update set login_email = excluded.login_email returning id),
    s as (insert into student (family_id, admission_no, full_name, dob, gender, status)
      values ((select id from f), ${`${TAG.toUpperCase()}-${label}`}, ${`${TAG} ${label}`}, '2022-01-01', 'boy', 'active') returning id, family_id)
    insert into enrolment (student_id, academic_year_id, institution_id, program_id, grade_id, admission_type,
      admission_date, fee_plan_id, status)
    select s.id, ${YEAR_RZG}, ${RZG}, ${BUDS}, ${grade}, 'new'::admission_type, '2027-04-01', ${fp!.id},
      'approved'::enrolment_status from s
    returning id, (select family_id from s) as family`);
  await db()
    .insert(guardian)
    .values([
      { familyId: r!.family, relation: "father", fullName: "Fictional father", email: FATHER },
      ...(emails[1] === undefined
        ? []
        : [{ familyId: r!.family, relation: "mother" as const, fullName: "Fictional mother", email: emails[1] }]),
    ])
    .onConflictDoNothing();
  made.push(r!.id);
  return r!.id;
}

const pay = async (enrolmentId: string, amount: number, receivedOn: string) => {
  const r = await collectPayment(
    COLLECTOR,
    collectInput.parse({ enrolmentId, amount, mode: "pos", reference: "POS-1", receivedOn }),
    TODAY,
    NOW,
  );
  if (!r.ok) throw new Error(r.code);
  return r;
};
const rowsOf = (col: "documentId" | "applicationId" | "enrolmentId", id: string) =>
  db().select().from(emailSend).where(eq(emailSend[col], id)).orderBy(asc(emailSend.sentAt), asc(emailSend.toAddress));
const prints = (documentId: string) =>
  db().select().from(documentPrint).where(eq(documentPrint.documentId, documentId));
const isPdf = (a: { content: Buffer }) => a.content.subarray(0, 5).toString() === "%PDF-";

beforeAll(async () => {
  for (const i of await db().select().from(institution)) names.set(i.id, i.name);
  trn = (await db().select({ t: institution.trn }).from(institution).where(eq(institution.id, RZG)))[0]!.t;
  await withActor(ADMIN_ID, "test", (tx) =>
    tx.update(institution).set({ trn: "100000000000003" }).where(eq(institution.id, RZG)),
  );
}, 60_000);

beforeEach(() => {
  taken.length = 0;
  refuse = () => false;
  useTransport(stub);
});

afterAll(async () => {
  useTransport(null);
  await withActor(ADMIN_ID, "test", (tx) => tx.update(institution).set({ trn }).where(eq(institution.id, RZG)));
  const ofForms = f.forms.length
    ? (await db().select({ id: enrolment.id }).from(enrolment).where(inArray(enrolment.applicationId, f.forms))).map(
        (e) => e.id,
      )
    : [];
  const all = [...made, ...ofForms];
  // insert-only rows go with the triggers off, as in the money tests; the mails first (they name the rest)
  await db().transaction(async (tx) => {
    await tx.execute(sql`set local session_replication_role = replica`);
    if (f.forms.length) await tx.delete(emailSend).where(inArray(emailSend.applicationId, f.forms));
    await tx.delete(emailSend).where(eq(emailSend.kind, "month_reminder")); // families of the whole database
    await tx.delete(familyRequest).where(eq(familyRequest.ask, TAG));
    await tx.delete(circular).where(eq(circular.title, TAG));
    if (!all.length) return;
    await tx.delete(emailSend).where(inArray(emailSend.enrolmentId, all));
    await tx.delete(refundRequest).where(inArray(refundRequest.enrolmentId, all));
    await tx.delete(leaveRequest).where(inArray(leaveRequest.enrolmentId, all));
    await tx.delete(transportRequest).where(inArray(transportRequest.enrolmentId, all));
    if (!made.length) return;
    const ids = sql.join(
      made.map((m) => sql`${m}::uuid`),
      sql`, `,
    );
    const col = async (name: "fee_plan_id" | "student_id") =>
      sql.join(
        (await tx.execute<{ id: string }>(sql`select ${sql.raw(name)} as id from enrolment where id in (${ids})`)).map(
          (r) => sql`${r.id}::uuid`,
        ),
        sql`, `,
      );
    const plans = await col("fee_plan_id");
    const students = await col("student_id");
    await tx.execute(
      sql`delete from document_print where document_id in (select id from document where enrolment_id in (${ids}))`,
    );
    await tx.execute(sql`delete from term_entry where enrolment_id in (${ids})`);
    await tx.execute(sql`delete from document where enrolment_id in (${ids})`);
    await tx.execute(sql`delete from refund where enrolment_id in (${ids})`);
    await tx.execute(sql`delete from payment where enrolment_id in (${ids})`);
    await tx.execute(sql`delete from fee_change_note where enrolment_id in (${ids})`);
    await tx.execute(sql`delete from fee_plan_line where fee_plan_id in (${plans})`);
    await tx.delete(enrolment).where(inArray(enrolment.id, made));
    await tx.execute(sql`delete from fee_plan where id in (${plans})`);
    await tx.execute(sql`delete from student where id in (${students})`);
  });
  await clearNumbers(RZG);
  await f.cleanup();
}, 60_000);

describe("the form's mails (before approval: the form's Email ID and the mother's address, Q33)", () => {
  it("form received: one mail to each parent under the institution's name, and a row for each", async () => {
    const id = await f.submit({ email: PARENT, fatherEmail: FATHER, motherEmail: MOTHER });
    const a = await row(id);
    expect(await sendEmail({ kind: "form_received", applicationId: id }, null)).toEqual({
      state: "sent",
      sent: [PARENT, MOTHER],
      failed: [],
    });
    expect(taken.map((m) => m.to)).toEqual([PARENT, MOTHER]);
    expect(taken[0]).toMatchObject({
      from: { name: names.get(RLC), address: "office@raiz.test" },
      subject: `Admission form received · ${a.reference}`,
    });
    expect(taken[0]!.text).toContain(a.reference);
    expect(taken[0]!.text).toContain("+971 2 555 0102"); // the seed's number of that institution
    // set off by whoever sends the public form: nothing they typed is passed on
    expect(taken[0]!.text).not.toContain(a.studentName);
    expect(taken[0]!.attachments).toBeUndefined();
    const rows = await rowsOf("applicationId", id);
    expect(rows).toMatchObject([
      { kind: "form_received", toAddress: PARENT, status: "sent", error: null, sentBy: null },
      { kind: "form_received", toAddress: MOTHER, status: "sent", error: null, sentBy: null },
    ]);
    expect(rows.every((r) => r.documentId === null && r.enrolmentId === null)).toBe(true);
    expect(rows[0]!.sentAt.getTime()).toBe(rows[1]!.sentAt.getTime()); // one attempt, one moment
    // each row is audited as an insert with the reason "email"
    const [log] = await db().select().from(changeLog).where(eq(changeLog.rowId, rows[0]!.id));
    expect(log).toMatchObject({ tableName: "email_send", action: "insert", reason: "email" });
  });

  it("the same address once; the father's address is never written to (Q33)", async () => {
    const same = await f.submit({ email: PARENT, fatherEmail: FATHER, motherEmail: PARENT.toUpperCase() });
    expect(await sendEmail({ kind: "form_received", applicationId: same }, null)).toMatchObject({ sent: [PARENT] });
    expect(taken).toHaveLength(1);

    const fatherOnly = await f.submit({ email: PARENT, fatherEmail: FATHER });
    expect(await sendEmail({ kind: "form_received", applicationId: fatherOnly }, null)).toMatchObject({
      sent: [PARENT],
    });
    expect(taken.map((m) => m.to)).toEqual([PARENT, PARENT]);
    // an unknown form: nothing to write about
    expect(await sendEmail({ kind: "rejected", applicationId: crypto.randomUUID() }, { id: OFFICER })).toEqual({
      state: "gone",
    });
  });

  it("more information needed carries the officer's note; not accepted gives no reason", async () => {
    const id = await f.submit({ email: PARENT, fatherEmail: FATHER });
    await sendEmail({ kind: "needs_info", applicationId: id, note: "Please send the passport copy" }, { id: OFFICER });
    expect(taken[0]!.text).toContain("Please send the passport copy");
    await sendEmail({ kind: "rejected", applicationId: id }, { id: OFFICER });
    expect(taken[1]!.subject).toContain((await row(id)).studentName);
    expect(taken[1]!.text).not.toContain("passport");
    expect((await rowsOf("applicationId", id)).map((r) => [r.kind, r.sentBy])).toEqual([
      ["needs_info", OFFICER],
      ["rejected", OFFICER],
    ]);
  });

  it("with email off nothing is attempted and nothing is written", async () => {
    const id = await f.submit({ email: PARENT, fatherEmail: FATHER });
    useTransport(null);
    expect(await sendEmail({ kind: "form_received", applicationId: id }, null)).toEqual({ state: "off" });
    expect(taken).toEqual([]);
    expect(await rowsOf("applicationId", id)).toEqual([]);
  });
});

describe("after approval: the student's Email ID and the mother's on file (Q33)", () => {
  let id: string;
  let enrolmentId: string;
  beforeAll(async () => {
    id = await f.submit({ email: PARENT, fatherEmail: FATHER, motherEmail: MOTHER });
    // nothing to send before the letter exists
    useTransport(stub);
    expect(await sendEmail({ kind: "approved", applicationId: id }, { id: OFFICER })).toEqual({
      state: "gone",
    });
    await f.confirm(id);
    expect(code(await approveApplication(OFFICER, id))).toBe("ok");
    [{ id: enrolmentId }] = await db().select().from(enrolment).where(eq(enrolment.applicationId, id));
  }, 60_000);

  it("approved: the admission letter is attached, and the row names the form, the year and the letter", async () => {
    expect(await sendEmail({ kind: "approved", applicationId: id }, { id: OFFICER })).toMatchObject({
      state: "sent",
      sent: [PARENT, MOTHER],
    });
    expect(taken).toHaveLength(2);
    const [file] = taken[0]!.attachments!;
    expect(taken[0]!.attachments).toHaveLength(1);
    expect(file!.filename).toMatch(/^admission-letter-.+-v1\.pdf$/);
    expect(isPdf(file!)).toBe(true);
    const [letter] = await db().select().from(document).where(eq(document.enrolmentId, enrolmentId));
    const rows = await rowsOf("applicationId", id);
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({ kind: "approved", enrolmentId, documentId: letter!.id, sentBy: OFFICER });
    // the Letter tab's line reads the newest attempt of that letter
    expect((await lastSends([letter!.id])).get(letter!.id)).toMatchObject({ sent: [PARENT, MOTHER], failed: [] });
    expect(await prints(letter!.id)).toEqual([]); // a letter is not a money document: no print record
  });

  it("allocated: the class in the house form, no attachment", async () => {
    await sendEmail({ kind: "allocated", enrolmentId }, { id: OFFICER });
    expect(taken[0]!.text).toContain("is in Grade 7.");
    expect(taken[0]!.attachments).toBeUndefined();
    expect((await rowsOf("enrolmentId", enrolmentId)).at(-1)).toMatchObject({
      kind: "allocated",
      applicationId: null,
      documentId: null,
    });
  });

  it("an answered leave request: the parents are told, with the reason; a closed or taken-back one is not", async () => {
    const [e] = await db().select().from(enrolment).where(eq(enrolment.id, enrolmentId));
    const request = async (outcome: "approved" | "rejected" | "closed" | "taken_back", answerReason?: string) => {
      const [r] = await withActor(OFFICER, "test", (tx) =>
        tx
          .insert(leaveRequest)
          .values({
            enrolmentId,
            institutionId: RLC,
            academicYearId: e!.academicYearId,
            fromDate: "2027-10-28",
            toDate: "2027-10-29",
            reason: "Family travel",
            askedBy: OFFICER,
            outcome,
            answerReason,
            answeredBy: OFFICER,
            answeredAt: new Date(),
          })
          .returning({ id: leaveRequest.id }),
      );
      return { kind: "leave_answered" as const, requestId: r!.id };
    };

    expect(await sendEmail(await request("approved"), { id: OFFICER })).toMatchObject({ sent: [PARENT, MOTHER] });
    expect(taken[0]!.subject).toContain("Leave request approved");
    expect(taken[0]!.text).toContain("28 Oct 2027 to 29 Oct 2027, was approved.");
    await sendEmail(await request("rejected", "The science test is that day."), { id: OFFICER });
    expect(taken[2]!.subject).toContain("Leave request rejected");
    expect(taken[2]!.text).toContain("Reason: The science test is that day.");
    for (const outcome of ["closed", "taken_back"] as const)
      expect(await sendEmail(await request(outcome), { id: OFFICER })).toEqual({ state: "gone" });
    expect(taken).toHaveLength(4);
  });

  it("an answered transport request: what was accepted, or why not; a closed or taken-back one is not mailed", async () => {
    const [e] = await db().select().from(enrolment).where(eq(enrolment.id, enrolmentId));
    const request = async (outcome: "accepted" | "declined" | "closed" | "taken_back", answerReason?: string) => {
      const [r] = await withActor(OFFICER, "test", (tx) =>
        tx
          .insert(transportRequest)
          .values({
            enrolmentId,
            institutionId: RLC,
            academicYearId: e!.academicYearId,
            kind: "stop",
            // December to March of a year from April
            months: 0b1111 << 8,
            askedBy: OFFICER,
            outcome,
            answerReason,
            answeredBy: OFFICER,
            answeredAt: new Date(),
          })
          .returning({ id: transportRequest.id }),
      );
      return { kind: "transport_answered" as const, requestId: r!.id };
    };

    expect(await sendEmail(await request("accepted"), { id: OFFICER })).toMatchObject({ sent: [PARENT, MOTHER] });
    expect(taken[0]!.subject).toContain("Transport request accepted");
    expect(taken[0]!.text).toContain("No transport in: December to March.");
    // the months really changed, where one passed while it waited
    await sendEmail({ ...(await request("accepted")), months: 0b111 << 9 }, { id: OFFICER });
    expect(taken[2]!.text).toContain("No transport in: January to March.");
    await sendEmail(await request("declined", "The bus is already planned."), { id: OFFICER });
    expect(taken[4]!.subject).toContain("Transport request declined");
    expect(taken[4]!.text).toContain("Reason: The bus is already planned.");
    for (const outcome of ["closed", "taken_back"] as const)
      expect(await sendEmail(await request(outcome), { id: OFFICER })).toEqual({ state: "gone" });
    expect(taken).toHaveLength(6);
    const rows = (await rowsOf("enrolmentId", enrolmentId)).filter((r) => r.kind === "transport_answered");
    expect(rows).toHaveLength(6);
  });

  it("an absence: to the addresses on file, and each attempt is a row", async () => {
    const job = { kind: "absence" as const, enrolmentId, day: "2027-10-25", half: false };
    expect(await sendEmail(job, { id: OFFICER })).toMatchObject({ state: "sent", sent: [PARENT, MOTHER] });
    expect(taken[0]!.subject).toContain("Absent today");
    expect(taken[0]!.text).toContain("25 Oct 2027");
    const rows = (await rowsOf("enrolmentId", enrolmentId)).filter((r) => r.kind === "absence");
    expect(rows.map((r) => r.toAddress)).toEqual([PARENT, MOTHER]);
  });

  it("a refund request goes to the staff who may refund at that institution, never to the parents", async () => {
    const [request] = await withActor(OFFICER, "test", (tx) =>
      tx
        .insert(refundRequest)
        .values({
          enrolmentId,
          institutionId: RLC,
          academicYearId: YEAR,
          term: 1,
          amount: 100,
          reason: "MAIL request",
          requestedBy: OFFICER,
        })
        .returning(),
    );
    expect(await sendEmail({ kind: "refund_requested", requestId: request!.id }, { id: OFFICER })).toMatchObject({
      state: "sent",
    });
    const to = taken.map((m) => m.to);
    expect(to).toContain("admin.lc@raiz.test"); // the seed's institution admin of Raiz Learning Centre
    for (const other of [PARENT, FATHER, MOTHER, "officer.lc@raiz.test", "admin@raiz.test", "officer@raiz.test"])
      expect(to).not.toContain(other);
    expect(taken[0]!.text).toContain("asked for a refund of AED 100");
    expect(taken[0]!.text).toContain("Term 1");
    expect((await rowsOf("enrolmentId", enrolmentId)).at(-1)).toMatchObject({ kind: "refund_requested" });

    // whoever has left is not written to from the day after, before the daily run has taken the role off (B5)
    const [admin] = await db().execute<{ id: string }>(
      sql`select id from auth.users where email = 'admin.lc@raiz.test'`,
    );
    const left = { userId: admin!.id, lastDay: "2026-01-31", leavingReason: "resigned", isActive: false } as const;
    const values = await staffValues(RLC, left);
    const gone = await withActor(ADMIN_ID, "test", (tx) => insertStaff(tx, values));
    taken.length = 0;
    await sendEmail({ kind: "refund_requested", requestId: request!.id }, { id: OFFICER });
    const staffId = await personOf(gone);
    await db().transaction(async (tx) => {
      await tx.execute(sql`set local session_replication_role = replica`);
      await tx.delete(staffEmployment).where(eq(staffEmployment.staffId, staffId));
      await tx.delete(staffMember).where(eq(staffMember.id, staffId));
    });
    expect(taken.map((m) => m.to)).not.toContain("admin.lc@raiz.test");
  });

  it("a role holder still gets a request mail on their last working day, and not from the day after (DR-56)", async () => {
    const [request] = await withActor(OFFICER, "test", (tx) =>
      tx
        .insert(refundRequest)
        .values({
          enrolmentId,
          institutionId: RLC,
          academicYearId: YEAR,
          term: 2,
          amount: 100,
          reason: "MAIL last day",
          requestedBy: OFFICER,
        })
        .returning(),
    );
    const [admin] = await db().execute<{ id: string }>(
      sql`select id from auth.users where email = 'admin.lc@raiz.test'`,
    );
    const day = today(); // the mail's own day, as the recipients are worked out
    const yesterday = new Date(Date.parse(`${day}T00:00:00Z`) - 86_400_000).toISOString().slice(0, 10);
    for (const [lastDay, gets] of [
      [day, true],
      [yesterday, false],
    ] as const) {
      const values = await staffValues(RLC, { userId: admin!.id, lastDay, leavingReason: "resigned" });
      const gone = await withActor(ADMIN_ID, "test", (tx) => insertStaff(tx, values));
      taken.length = 0;
      await sendEmail({ kind: "refund_requested", requestId: request!.id }, { id: OFFICER });
      const staffId = await personOf(gone);
      await db().transaction(async (tx) => {
        await tx.execute(sql`set local session_replication_role = replica`);
        await tx.delete(staffEmployment).where(eq(staffEmployment.staffId, staffId));
        await tx.delete(staffMember).where(eq(staffMember.id, staffId));
      });
      const to = taken.map((m) => m.to);
      if (gets) expect(to).toContain("admin.lc@raiz.test");
      else expect(to).not.toContain("admin.lc@raiz.test");
    }
  });
});

describe("the invitation with the admission letter (stage 4, task 2.3)", () => {
  const to = (who: string) => `${who}.invite.${TAG}@example.com`;
  const INVITE = /\/family\/choose-password\?token=([\w-]{43})\n/;
  const families: string[] = [];
  async function admitted(email: string, motherEmail?: string) {
    const id = await f.submit({ email, motherEmail });
    await f.confirm(id);
    expect(code(await approveApplication(OFFICER, id))).toBe("ok");
    const [e] = await db().select().from(enrolment).where(eq(enrolment.applicationId, id));
    const familyId = await familyOf(e!.studentId);
    families.push(familyId);
    return { id, familyId };
  }
  const login = async (familyId: string) =>
    (await db().select().from(familyLogin).where(eq(familyLogin.familyId, familyId)))[0];
  const send = (applicationId: string) => sendEmail({ kind: "approved", applicationId }, { id: OFFICER });
  const invitations = () => taken.filter((m) => INVITE.test(m.text));

  afterAll(() =>
    db().transaction(async (tx) => {
      await tx.execute(sql`set local session_replication_role = replica`);
      await tx.delete(emailSend).where(inArray(emailSend.familyId, families));
    }),
  );

  it("first approval: the login email gets the letter and the link, the mother the letter only; a sibling none", async () => {
    const first = await admitted(to("first"), to("first-mother"));
    expect(await send(first.id)).toMatchObject({ state: "sent", sent: [to("first"), to("first-mother")] });
    expect(taken[0]!.subject).toContain("is admitted to Raiz Learning Centre");
    expect(taken[0]!.text).toContain("Dear Fictional Father,");
    expect(taken[0]!.text).toContain("is admitted to Grade 7 for 2027 to 2028. The admission letter is attached.");
    expect(invitations().map((m) => m.to)).toEqual([to("first")]);
    expect(taken[0]!.text).toContain("http://localhost:3000/family/choose-password?token=");
    expect(taken.every((m) => m.attachments!.length === 1)).toBe(true);
    expect(await login(first.familyId)).toMatchObject({ invitedAt: expect.any(Date), userId: null });
    // the mail's log holds neither the link nor the token
    const token = INVITE.exec(taken[0]!.text)![1]!;
    expect(JSON.stringify(await rowsOf("applicationId", first.id))).not.toContain(token);

    taken.length = 0;
    await send(first.id); // "Send again": the letter only
    const sibling = await admitted(to("first"));
    expect(sibling.familyId).toBe(first.familyId);
    await send(sibling.id);
    expect(taken).toHaveLength(4); // the mother's address stays on file, so both mails have both
    expect(invitations()).toEqual([]);
  }, 60_000);

  it("a mail the login email did not take leaves no invitation: Send again invites", async () => {
    const a = await admitted(to("refused"), to("refused-mother"));
    refuse = (address) => address === to("refused");
    expect(await send(a.id)).toMatchObject({ state: "sent", failed: [to("refused")] });
    expect((await login(a.familyId))!.invitedAt).toBeNull();
    refuse = () => false;
    taken.length = 0;
    await send(a.id);
    expect(invitations().map((m) => m.to)).toEqual([to("refused")]);
    expect((await login(a.familyId))!.invitedAt).not.toBeNull();
  }, 60_000);

  it("two sends at once invite once", async () => {
    const a = await admitted(to("twins"));
    const b = await admitted(to("twins"));
    await Promise.all([send(a.id), send(b.id)]);
    expect(taken).toHaveLength(2);
    expect(invitations()).toHaveLength(1);
  }, 60_000);

  it("the invitation and the new password on their own name the family, and no staff member sends them", async () => {
    const a = await admitted(to("own"));
    for (const kind of ["family_invite", "family_password"] as const) {
      taken.length = 0;
      const token = "A".repeat(43);
      expect(await sendEmail({ kind, familyId: a.familyId, token }, null)).toMatchObject({ sent: [to("own")] });
      expect(taken[0]!.text).toContain(`token=${token}`);
      expect(taken[0]!.text).toContain("Raiz Learning Centre");
      expect(taken[0]!.attachments).toBeUndefined();
    }
    const rows = await db().select().from(emailSend).where(eq(emailSend.familyId, a.familyId));
    expect(rows.map((r) => [r.kind, r.sentBy, r.applicationId, r.enrolmentId]).sort()).toEqual([
      ["family_invite", null, null, null],
      ["family_password", null, null, null],
    ]);
    const bare = { kind: "family_password" as const, toAddress: to("own"), status: "sent" as const };
    expect(await broken(db().insert(emailSend).values(bare))).toBe("email_send_family");
  }, 60_000);
});

describe("money documents go through the print record", () => {
  it("a receipt: the first email is the original, the next a COPY; each attempt is a row", async () => {
    const id = await pupil("R1");
    const paid = await pay(id, 500, "2027-04-10");
    expect(await sendEmail({ kind: "receipt", documentIds: [paid.documentId] }, COLLECTOR)).toEqual({
      state: "sent",
      sent: [PARENT, MOTHER],
      failed: [],
    });
    expect(taken).toHaveLength(2);
    expect(taken[0]).toMatchObject({
      from: { name: names.get(RZG) },
      to: PARENT,
      subject: `Receipt ${paid.receiptNo} · ${TAG} R1`,
    });
    expect(taken[0]!.attachments!.map((a) => a.filename)).toEqual([`receipt-${paid.receiptNo}.pdf`]);
    expect(isPdf(taken[0]!.attachments![0]!)).toBe(true);
    expect(await prints(paid.documentId)).toMatchObject([{ via: "email", printedBy: ADMIN_ID }]);
    expect(await rowsOf("documentId", paid.documentId)).toMatchObject([
      { kind: "receipt", toAddress: PARENT, status: "sent", enrolmentId: id, applicationId: null, sentBy: ADMIN_ID },
      { kind: "receipt", toAddress: MOTHER, status: "sent", enrolmentId: id, applicationId: null, sentBy: ADMIN_ID },
    ]);

    const first = taken[0]!.attachments![0]!.content;
    await sendEmail({ kind: "receipt", documentIds: [paid.documentId] }, COLLECTOR);
    expect(await prints(paid.documentId)).toHaveLength(2);
    expect(taken[2]!.attachments![0]!.content.equals(first)).toBe(false); // the second says COPY
    expect(await rowsOf("documentId", paid.documentId)).toHaveLength(4);
  });

  it("a send no address took: the rows say failed, the print is taken back, the payment stays", async () => {
    const id = await pupil("R2");
    const paid = await pay(id, 500, "2027-04-10");
    refuse = () => true;
    expect(await sendEmail({ kind: "receipt", documentIds: [paid.documentId] }, COLLECTOR)).toEqual({
      state: "failed",
      sent: [],
      failed: [PARENT, MOTHER],
    });
    expect(await prints(paid.documentId)).toEqual([]); // the original is still to come
    expect(await rowsOf("documentId", paid.documentId)).toMatchObject([
      { status: "failed", error: "550 mailbox unavailable", toAddress: PARENT },
      { status: "failed", error: "550 mailbox unavailable", toAddress: MOTHER },
    ]);
    const [p] = await db().select().from(payment).where(eq(payment.id, paid.paymentId));
    expect(p).toMatchObject({ amount: 500, cancelledAt: null });
    expect((await lastSends([paid.documentId])).get(paid.documentId)).toMatchObject({
      sent: [],
      failed: [PARENT, MOTHER],
    });

    // one address refuses: the other has the original, and the screen names both
    refuse = (to) => to === MOTHER;
    expect(await sendEmail({ kind: "receipt", documentIds: [paid.documentId] }, COLLECTOR)).toEqual({
      state: "sent",
      sent: [PARENT],
      failed: [MOTHER],
    });
    expect(await prints(paid.documentId)).toHaveLength(1);
    expect((await lastSends([paid.documentId])).get(paid.documentId)).toMatchObject({
      sent: [PARENT],
      failed: [MOTHER],
    });
  });

  it("a refund: the refund letter and its credit note in one mail, a print for each", async () => {
    const id = await pupil("R3");
    await pay(id, 3840, "2027-04-10");
    await pay(id, 3920, "2027-09-05");
    // Nov + Dec transport unticked: Term 2 is overpaid 760
    const saved = await busMonths(COLLECTOR.id, id, ten(1023 & ~(3 << 5)), "away in November");
    expect(saved).toMatchObject({ ok: true });
    const r = await refundOverpaid(
      SUPER,
      refundInput("2027-12-31").parse({
        enrolmentId: id,
        term: 2,
        amount: 760,
        refundedOn: "2027-11-16",
        mode: "account_transfer",
        reference: "TRF 90417",
        reason: "Away in November",
      }),
      "2027-11-16",
    );
    if (!r.ok) throw new Error(r.code);
    expect(await sendEmail({ kind: "refund", documentIds: [r.letterId, r.creditNoteId] }, SUPER)).toMatchObject({
      state: "sent",
      sent: [PARENT, MOTHER],
    });
    expect(taken[0]!.subject).toBe(`Refund ${r.creditNoteNo} · ${TAG} R3`);
    expect(taken[0]!.attachments!.map((a) => a.filename)).toEqual([
      `refund-letter-${r.creditNoteNo}.pdf`,
      `credit-note-${r.creditNoteNo}.pdf`,
    ]);
    expect(await prints(r.letterId)).toHaveLength(1);
    expect(await prints(r.creditNoteId)).toHaveLength(1);
    expect(await rowsOf("documentId", r.letterId)).toHaveLength(2); // the rows name the letter
  });

  it("a cancelled receipt: its credit note, and the mail names the receipt it cancels", async () => {
    const id = await pupil("R4");
    const paid = await pay(id, 500, "2027-04-10");
    const c = await cancelReceipt(
      SUPER,
      cancelInput.parse({ paymentId: paid.paymentId, reason: "Wrong student" }),
      "2027-11-16",
    );
    if (!c.ok) throw new Error(c.code);
    expect(await sendEmail({ kind: "cancelled", documentIds: [c.creditNoteId!] }, SUPER)).toMatchObject({
      state: "sent",
    });
    expect(taken[0]!.subject).toBe(`Receipt cancelled · ${TAG} R4`);
    expect(taken[0]!.text).toContain(paid.receiptNo);
    expect(taken[0]!.text).toContain(c.creditNoteNo!);
    expect(taken[0]!.attachments!.map((a) => a.filename)).toEqual([`credit-note-${c.creditNoteNo}.pdf`]);
  });

  it("documents of two students, or one that is not a money document, are never mailed", async () => {
    const [a, b] = [await pupil("R5"), await pupil("R6")];
    const [pa, pb] = [await pay(a, 100, "2027-04-10"), await pay(b, 100, "2027-04-10")];
    expect(await sendEmail({ kind: "receipt", documentIds: [pa.documentId, pb.documentId] }, COLLECTOR)).toEqual({
      state: "gone",
    });
    const [letter] = await db()
      .select({ id: document.id })
      .from(document)
      .where(eq(document.kind, "admission_letter"))
      .limit(1);
    if (letter)
      expect(await sendEmail({ kind: "receipt", documentIds: [letter.id] }, COLLECTOR)).toEqual({ state: "gone" });
    expect(taken).toEqual([]);
    expect(await prints(pa.documentId)).toEqual([]);
    // only the father's address on file: nothing is sent, and the receipt's original is not used up
    const lone = await pupil("R7", []);
    const pl = await pay(lone, 100, "2027-04-10");
    expect(await sendEmail({ kind: "receipt", documentIds: [pl.documentId] }, COLLECTOR)).toEqual({
      state: "no_address",
    });
    expect(await prints(pl.documentId)).toEqual([]);
  });
});

describe("feeReminders: the amount is the Pending tab's, worked out on the server", () => {
  it("by term, by one term, and up to a month; a student with no address has no job", async () => {
    const owing = await pupil("F1");
    const lone = await pupil("F2", [null, " "]);
    const listed = async (over: object) =>
      (
        await collectionList(SUPER, { yearIds: YEARS, institutionId: RZG, payment: "pending", ...over }, TODAY)
      ).rows.find((r) => r.id === owing)!;
    const jobs = (over: object) =>
      feeReminders(SUPER, { yearIds: YEARS, institutionId: RZG, ...over }, [owing, lone], TODAY);

    // 15 Nov: Terms 1 and 2 are due
    const all = await jobs({});
    expect(all).toHaveLength(2);
    expect(all.find((j) => j.job === null)).toMatchObject({ institutionId: RZG });
    const job = all.find((j) => j.job)!.job!;
    expect(job).toEqual({
      kind: "fee_reminder",
      enrolmentId: owing,
      amount: (await listed({})).pending,
      lines: ["Term 1: AED 3,840", "Term 2: AED 3,920"],
    });
    expect(job.kind === "fee_reminder" && job.amount).toBe(7760);

    expect((await jobs({ term: 2 })).find((j) => j.job)!.job).toMatchObject({
      amount: 3920,
      lines: ["Term 2: AED 3,920"],
    });
    const month = (await jobs({ month: "2027-06" })).find((j) => j.job)!.job!; // to June
    expect(month).toMatchObject({ amount: (await listed({ month: "2027-06" })).pending });
    expect(month.kind === "fee_reminder" && month.lines).toEqual(["This is for the fees up to Jun."]);
    // a student who is not ticked, or owes nothing under the filter, is not reminded
    expect(await feeReminders(SUPER, { yearIds: YEARS, institutionId: RZG }, [crypto.randomUUID()], TODAY)).toEqual([]);

    expect(await sendEmail(job, COLLECTOR)).toMatchObject({ state: "sent", sent: [PARENT, MOTHER] });
    expect(taken[0]!.subject).toBe(`Fee reminder · ${TAG} F1`);
    expect(taken[0]!.text).toContain(`AED 7,760 is due for ${TAG} F1`);
    expect(taken[0]!.text).toContain("Term 2: AED 3,920");
    expect(taken[0]!.attachments).toBeUndefined();
    expect(await rowsOf("enrolmentId", owing)).toMatchObject([{ kind: "fee_reminder" }, { kind: "fee_reminder" }]);
  });

  it("asks for what the student still owes that institution for earlier years, except by one term (DR-10)", async () => {
    const owing = await pupil("F3");
    const old = await owedBefore(owing, RZG, 540);
    const moved = await pupil("F4");
    made.push(old, await owedBefore(moved, RLC, 900));
    const job = async (over: object, id = owing) => (await feeReminders(SUPER, { yearIds: YEARS, ...over }, [id], TODAY))[0]!.job; // prettier-ignore

    expect(await job({})).toMatchObject({
      enrolmentId: owing,
      amount: 7760 + 540,
      lines: ["Term 1: AED 3,840", "Term 2: AED 3,920", "Still owed for 2025 to 2026: AED 540"],
    });
    // what is owed to the other institution is its own to ask for
    expect(await job({}, moved)).toMatchObject({ amount: 7760, lines: ["Term 1: AED 3,840", "Term 2: AED 3,920"] });
    expect(await job({ term: 2 })).toMatchObject({ amount: 3920, lines: ["Term 2: AED 3,920"] });
    const { rows } = await collectionList(SUPER, { yearIds: YEARS, month: "2027-06" }, TODAY);
    const toJune = rows.find((r) => r.id === owing)!.pending;
    expect(await job({ month: "2027-06" })).toMatchObject({
      amount: toJune + 540,
      lines: [`Up to Jun: AED ${toJune.toLocaleString("en-US")}`, "Still owed for 2025 to 2026: AED 540"],
    });

    // Term 1 of that year, 162, was paid with 200: what is left in all is asked for, as the parent's Fees say
    await insertPayment({
      enrolmentId: old,
      institutionId: RZG,
      academicYearId: OLD_YEARS[1]!,
      amount: 200,
      receivedOn: "2025-05-01",
      mode: "cash",
      receiptNo: `${TAG}-old`,
      imported: true, // taken before the system: no VAT split, no receipt
      createdBy: ADMIN_ID,
    });
    expect(await job({})).toMatchObject({ amount: 7760 + 340 });

    // sent from that year's own list ("Open that year"): the same figure, and the year by its name
    const there = async (over: object = {}) =>
      (await feeReminders(SUPER, { yearIds: OLD_YEARS, institutionId: RZG, ...over }, [old], TODAY)).map((r) => r.job);
    expect(await there()).toEqual([
      { kind: "fee_reminder", enrolmentId: old, amount: 340, lines: ["Still owed for 2025 to 2026: AED 340"] },
    ]);
    expect(await there({ term: 2 })).toMatchObject([{ amount: 216, lines: ["Term 2 of 2025 to 2026: AED 216"] }]);
  });
});

// runs after the mails above, which are of every kind that goes to a family (DR-71)
// P9's table, the rows with no test of their own above (approved, absence, leave and transport answered, refund and
// credit note, the form's mails, class given, receipt cancelled, a new password): who, what, and the family on the row.
describe("the rows of P9's table", () => {
  const ofPupil = async (enrolmentId: string) =>
    (
      await db()
        .select({ familyId: student.familyId })
        .from(enrolment)
        .innerJoin(student, eq(student.id, enrolment.studentId))
        .where(eq(enrolment.id, enrolmentId))
    )[0]!.familyId;
  const last = async (familyId: string, kind: string) =>
    (await db().select().from(emailSend).where(eq(emailSend.familyId, familyId))).filter((r) => r.kind === kind);

  it("payment received online: the receipt to the family, sent by no member of staff", async () => {
    const id = made[0]!;
    const familyId = await ofPupil(id);
    const paid = await pay(id, 10, TODAY);
    const [online] = await db()
      .insert(onlinePayment)
      .values({ institutionId: RZG, familyId, what: "month", amountFils: 1000, source: "login" })
      .returning({ id: onlinePayment.id });
    const taker = (onlinePaymentId: string | null, createdBy: string | null) =>
      db().transaction(async (tx) => {
        await tx.execute(sql`set local session_replication_role = replica`); // a payment is never changed
        await tx.update(payment).set({ onlinePaymentId, createdBy }).where(eq(payment.receiptNo, paid.receiptNo));
      });
    await taker(online!.id, null);
    try {
      expect(await sendEmail({ kind: "receipt", documentIds: [paid.documentId] }, null)).toMatchObject({
        sent: [PARENT, MOTHER],
      });
      expect(taken.map((m) => [m.to, m.attachments!.every(isPdf)])).toEqual([
        [PARENT, true],
        [MOTHER, true],
      ]);
      expect(taken[0]!.subject).toContain(`Receipt ${paid.receiptNo}`);
      expect((await last(familyId, "receipt")).filter((r) => r.documentId === paid.documentId)).toMatchObject([
        { sentBy: null },
        { sentBy: null },
      ]);
    } finally {
      await taker(null, OFFICER);
      await db().transaction(async (tx) => {
        await tx.execute(sql`set local session_replication_role = replica`); // nor an online payment deleted
        await tx.delete(onlinePayment).where(eq(onlinePayment.id, online!.id));
      });
    }
  });

  it("28th of each month: what is to pay for each child, with what is pending", async () => {
    const familyId = await ofPupil(made[0]!);
    await sendMonthReminders("2027-11-28");
    const mine = taken.filter((m) => m.to === PARENT);
    expect(mine).toHaveLength(1);
    expect(mine[0]!.subject).toMatch(/^November fees: AED [\d,]+$/);
    expect(mine[0]!.text).toContain("To pay by the end of November: ");
    expect(mine[0]!.text).toMatch(/AED [\d,]+ to Raiz Global[,.]/);
    expect(taken.map((m) => m.to)).toContain(MOTHER);
    expect((await last(familyId, "month_reminder")).map((r) => r.toAddress).sort()).toEqual([MOTHER, PARENT].sort());
  });

  it("a change request answered: done, or declined with the reason", async () => {
    const familyId = await ofPupil(made[0]!);
    for (const [outcome, answerReason] of [
      ["answered", null],
      ["declined", "Bring the new contract."],
    ] as const) {
      const [r] = await db()
        .insert(familyRequest)
        .values({
          familyId,
          about: "contacts",
          ask: TAG,
          askedBy: OFFICER,
          outcome,
          answerReason,
          answeredBy: OFFICER,
          answeredAt: new Date(),
        }) // prettier-ignore
        .returning({ id: familyRequest.id });
      taken.length = 0;
      expect(await sendEmail({ kind: "family_answered", requestId: r!.id, institutionId: RZG }, { id: OFFICER })) //
        .toMatchObject({ sent: [PARENT, MOTHER] });
      expect(taken[0]!.subject).toBe(`Your change request ${outcome === "answered" ? "is done" : "was declined"}`);
      expect(taken[0]!.text).toContain("Raiz Global");
      if (answerReason) expect(taken[0]!.text).toContain(`Reason: ${answerReason}`);
    }
    expect((await last(familyId, "family_answered")).length).toBe(4);
  });

  it("a reminder sent by hand: the amount and what it is made of", async () => {
    const id = made[0]!;
    const job = { kind: "fee_reminder" as const, enrolmentId: id, amount: 250, lines: ["Term 2: AED 250"] };
    expect(await sendEmail(job, { id: OFFICER })).toMatchObject({ sent: [PARENT, MOTHER] });
    expect(taken[0]!.text).toContain("AED 250 is due for");
    expect(taken[0]!.text).toContain("Term 2: AED 250");
    expect((await last(await ofPupil(id), "fee_reminder")).length).toBeGreaterThan(0);
  });
});

describe("every mail to a family names it", () => {
  it("each kind sent about a child carries the child's family, the staff's request none", async () => {
    const rows = await db()
      .select({ kind: emailSend.kind, familyId: emailSend.familyId, childs: student.familyId })
      .from(emailSend)
      .innerJoin(enrolment, eq(enrolment.id, emailSend.enrolmentId))
      .innerJoin(student, eq(student.id, enrolment.studentId))
      .where(
        inArray(
          emailSend.enrolmentId,
          (await db().select({ id: enrolment.id }).from(enrolment).where(inArray(enrolment.applicationId, f.forms)))
            .map((e) => e.id)
            .concat(made),
        ),
      );
    for (const r of rows)
      expect([r.kind, r.familyId]).toEqual([r.kind, r.kind === "refund_requested" ? null : r.childs]);
    expect([...new Set(rows.map((r) => r.kind))].sort()).toEqual(
      expect.arrayContaining([
        "absence",
        "allocated",
        "approved",
        "cancelled",
        "leave_answered",
        "receipt",
        "refund",
        "transport_answered",
      ]),
    );
  });

  it("a fee reminder too, and the database refuses a new family mail without it", async () => {
    const id = made[0]!;
    await sendEmail({ kind: "fee_reminder", enrolmentId: id, amount: 100, lines: [] }, { id: OFFICER });
    const sent = (await rowsOf("enrolmentId", id)).filter((r) => r.kind === "fee_reminder");
    expect(sent.length).toBeGreaterThan(0);
    expect(sent.every((r) => r.familyId !== null)).toBe(true);
    expect(
      await broken(
        db().insert(emailSend).values({ kind: "allocated", enrolmentId: id, toAddress: PARENT, status: "sent" }),
      ),
    ).toBe("email_send_family");
  });
});

describe("a circular (T5)", () => {
  it("sends no mail and writes no row, for parents or for teachers", async () => {
    const sends = async () => (await db().select({ id: emailSend.id }).from(emailSend)).length;
    const before = await sends();
    const fields = { institutionId: RLC, title: TAG, text: "Sports day.", gradeIds: [], divisionIds: [], link: null };
    expect(await postCircular(SUPER, { ...fields, readers: "parents", scope: "all" }, null)).toEqual({ ok: true });
    expect(await postCircular(SUPER, { ...fields, readers: "teachers" }, null)).toEqual({ ok: true });
    expect([taken.length, await sends()]).toEqual([0, before]);
    // the mails of this app are sent from its actions, after the answer (lib/email/after.ts)
    expect(readFileSync("lib/actions/circulars.ts", "utf8")).not.toMatch(/email/i);
  });
});

describe("email_send in the database", () => {
  it("names its subject, keeps an error only for a failure, and is never changed or deleted", async () => {
    const id = await f.submit({ email: PARENT, fatherEmail: FATHER });
    await sendEmail({ kind: "form_received", applicationId: id }, null);
    const [r] = await rowsOf("applicationId", id);
    const values = { kind: "form_received", toAddress: PARENT, status: "sent" } as const;
    expect(await broken(db().insert(emailSend).values(values))).toBe("email_send_subject");
    // each kind names what it is about and nothing else (DR-72)
    // a family's kind names its family too, so only the subject is wrong below
    const [{ studentId }] = await db().select().from(enrolment).where(eq(enrolment.id, made[0]!));
    const familyId = await familyOf(studentId);
    for (const other of [
      { applicationId: id, institutionId: RLC },
      { applicationId: id, enrolmentId: made[0] },
      { kind: "fee_reminder", applicationId: id, familyId },
      { kind: "approved", applicationId: id, familyId },
      { kind: "staff_expiry", enrolmentId: made[0] },
      { kind: "salary_slip", institutionId: RLC },
    ] as const)
      expect(
        await broken(
          db()
            .insert(emailSend)
            .values({ ...values, ...other }),
        ),
        JSON.stringify(other),
      ).toBe("email_send_subject");
    expect(
      await broken(
        db()
          .insert(emailSend)
          .values({ ...values, applicationId: id, error: "x" }),
      ),
    ).toBe("email_send_error");
    expect(
      await broken(
        db()
          .insert(emailSend)
          .values({ ...values, applicationId: id, status: "failed" }),
      ),
    ).toBe("email_send_error");
    const refused = async (write: Promise<unknown>) => {
      try {
        await write;
        return "";
      } catch (e) {
        return (e as { cause?: { message?: string } }).cause?.message ?? String(e);
      }
    };
    expect(await refused(db().update(emailSend).set({ toAddress: MOTHER }).where(eq(emailSend.id, r!.id)))).toContain(
      "are kept",
    );
    expect(await refused(db().delete(emailSend).where(eq(emailSend.id, r!.id)))).toContain("are kept");
    // retention's switch alone does not open a row that names more than a form
    const withYear = await rowsOf("enrolmentId", made[0]!);
    expect(withYear.length).toBeGreaterThan(0);
    const purge = db().transaction(async (tx) => {
      await tx.execute(sql`set local app.retention_purge = 'on'`);
      await tx.delete(emailSend).where(eq(emailSend.id, withYear[0]!.id));
    });
    expect(await refused(purge)).toContain("are kept");
  });

  it("has row level security on and no policy, and nothing granted to the Data API's roles", async () => {
    const [t] = await db().execute<{ on: boolean }>(
      sql`select relrowsecurity as on from pg_class where oid = 'public.email_send'::regclass`,
    );
    expect(t!.on).toBe(true);
    expect(await db().execute(sql`select 1 from pg_policies where tablename = 'email_send'`)).toHaveLength(0);
    const grants = await db().execute(
      sql`select 1 from information_schema.role_table_grants
          where table_name = 'email_send' and grantee in ('anon', 'authenticated')`,
    );
    expect(grants).toHaveLength(0);
  });
});
