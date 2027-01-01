// The test data wipe before go-live (docs/runbooks/go-live.md B9 and B11; the owner's answer of 19 Nov 2026). Run by
// the owner, with their OK at the time, from their own terminal. Without --wipe it only counts. Delete this script once
// the go-live checklist is signed (B12): after that, every form is real.
// Env: DATABASE_URL, SUPABASE_URL, SUPABASE_SECRET_KEY (the target project's; set in the shell, never in a file).
// Flags: [--confirm <project ref>] (required for a Supabase project) [--wipe <the number of applications counted>]
import { parseArgs } from "node:util";
import { pathToFileURL } from "node:url";
import { inArray, isNotNull, or, sql } from "drizzle-orm";
import { supabaseAdmin } from "@/lib/auth/supabase";
import { db, type Db, type Tx } from "@/lib/db/client";
import {
  academicYear,
  actingClassTeacher,
  application,
  appraisal,
  bankMatch,
  bankMatchLine,
  bookEntry,
  bookEntryCheck,
  bookItem,
  bookLine,
  bookParty,
  bookSetAside,
  books,
  bus,
  busCrew,
  busCrewTurn,
  busInstitution,
  busPlace,
  busPosition,
  busRoute,
  busRouteArea,
  certificateCounter,
  circular,
  circularAudience,
  circularRead,
  dayClose,
  dayCloseBox,
  dayCloseCollector,
  dayCount,
  division,
  divisionTimetable,
  document,
  documentPrint,
  emailSend,
  enrolment,
  family,
  familyBellRead,
  familyCircularRead,
  familyLink,
  familyLogin,
  familyRequest,
  feeChangeNote,
  feePlan,
  guardian,
  hrStart,
  issuedNumber,
  leaveRequest,
  monthClose,
  nomodEvent,
  numberCounter,
  onlinePayment,
  onlinePaymentPart,
  payLink,
  payment,
  receiptFlag,
  reRegistration,
  refund,
  refundRequest,
  reportCard,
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
  staffMember,
  staffSalary,
  staffWarning,
  student,
  studentAbsence,
  studentRemark,
  teacherRemark,
  termEntry,
  transportNote,
  transportRequest,
  vatSettledMonth,
} from "@/lib/db/schema";
import { withActor } from "@/lib/db/with-actor";
import { checkTarget } from "./create-staff";

export const REASON = "test data wipe";

export type Counts = {
  applications: number;
  students: number;
  families: number;
  guardians: number;
  familyLogins: number;
  familyRequests: number;
  enrolments: number;
  feePlans: number;
  documents: number;
  payments: number;
  /** Attempts and reports of paying online. */
  onlinePayments: number;
  refunds: number;
  termEntries: number;
  feeNotes: number;
  prints: number;
  /** Mails sent and tried (`email_send`). */
  emails: number;
  /** Entries of the Accounts portal, in books started on test data. */
  bookEntries: number;
  /** HR's staff records. A class teacher's bare name, from Masters, is no record and stays. */
  staffRecords: number;
  /** The Transportation portal's buses: until go-live every one is made up (stage 3, decision 13). */
  buses: number;
  /** Objects in the form's buckets: photos, documents and staged document files (ADR-038). */
  files: number;
  counters: number;
};

/**
 * Everything a form and its processing made, the staff records, and the receipt and credit-note counters. Masters,
 * divisions, staff logins, exports and the audit log are not counted.
 */
export async function countTestData(exec: Db | Tx): Promise<Counts> {
  const [c] = await exec.execute<Counts>(sql`select
    (select count(*) from application)::int as applications,
    (select count(*) from student)::int as students,
    (select count(*) from family)::int as families,
    (select count(*) from guardian)::int as guardians,
    (select count(*) from family_login)::int as "familyLogins",
    (select count(*) from family_request)::int as "familyRequests",
    (select count(*) from enrolment)::int as enrolments,
    (select count(*) from fee_plan)::int as "feePlans",
    (select count(*) from document)::int as documents,
    (select count(*) from payment)::int as payments,
    (select count(*) from online_payment)::int as "onlinePayments",
    (select count(*) from refund)::int as refunds,
    (select count(*) from term_entry)::int as "termEntries",
    (select count(*) from fee_change_note)::int as "feeNotes",
    (select count(*) from document_print)::int as prints,
    (select count(*) from email_send)::int as emails,
    (select count(*) from book_entry)::int as "bookEntries",
    (select count(*) from staff_employment where joined_on is not null)::int as "staffRecords",
    (select count(*) from bus)::int as buses,
    (select count(*) from storage.objects where bucket_id in ('photos', 'documents', 'uploads', 'staff-files', 'teachers', 'transport'))::int as files,
    ((select count(*) from number_counter) + (select count(*) from certificate_counter))::int as counters`);
  return c;
}

/** What keeps a finalized month as it is (m18_salaries), switched off only to wipe test data. */
export const SALARY_GUARDS = [
  ["salary_paid", "salary_paid_no_change"],
  ["salary_advance_part", "salary_advance_part_no_change"],
  ["salary_part", "salary_part_no_change"],
  ["salary_line", "salary_line_no_change"],
  ["salary_run", "salary_run_no_change"],
  ["salary_advance", "salary_advance_guard"],
] as const;

/**
 * Deletes every form and what it made, in one transaction (the caller's, with the actor set): the audit trigger
 * records each delete with the reason "test data wipe", and nothing earlier in the audit log goes. Refuses, deleting
 * nothing, unless the applications are exactly the number the dry run showed: a form that arrived since may be real.
 */
export async function wipeIn(tx: Tx, expected: number): Promise<Counts> {
  await tx.execute(sql`lock table application in exclusive mode`); // a form submitted now waits for the count
  const before = await countTestData(tx);
  if (before.applications !== expected)
    throw new Error(
      `The dry run showed ${expected} applications, there are ${before.applications} now: nothing was wiped. ` +
        `Count again and check no real form has arrived.`,
    );
  // Document versions and money rows are never deleted (triggers document_no_change, document_print_no_change,
  // term_entry_no_change, fee_change_note_no_change, payment_guard, refund_no_change, and a mail's row by
  // email_send_no_change, and the books' own guards), nor are leaves, warnings, number counters and the books' people
  // and suppliers; this is the one exception, audited like the rest. The guards are
  // off only inside this transaction: a failure rolls the switch back with everything else. Order: the books name
  // payments and refunds, a mail its document, form or year, a print its document, a document its payment, an entry
  // its payment. The books' accounts list stays, as the other masters.
  const guards = [
    ["receipt_flag", "receipt_flag_guard"],
    ["book_line", "book_line_no_change"],
    ["book_entry_check", "book_entry_check_no_change"],
    ["vat_settled_month", "vat_month_guard"],
    ["book_entry", "book_entry_no_change"],
    ["book_item", "book_item_guard"],
    ["bank_match_line", "bank_match_line_guard"],
    ["bank_match", "bank_match_guard"],
    ["book_set_aside", "book_set_aside_no_change"],
    ["day_count", "day_count_no_change"],
    ["day_close_box", "day_close_box_no_change"],
    ["day_close_collector", "day_close_collector_no_change"],
    ["day_close", "day_close_no_change"],
    ["month_close", "month_close_no_change"],
    ["books", "books_no_change"],
    ["email_send", "email_send_no_change"],
    ["document", "document_no_change"],
    ["document_print", "document_print_no_change"],
    ["term_entry", "term_entry_no_change"],
    ["fee_change_note", "fee_change_note_no_change"],
    ["refund", "refund_no_change"],
    ["payment", "payment_guard"],
    ["online_payment_part", "online_payment_part_no_change"],
    ["online_payment", "online_payment_guard"],
    ["nomod_event", "nomod_event_no_change"],
    ["issued_number", "issued_number_no_change"],
    ["appraisal", "appraisal_guard"],
    ["acting_class_teacher", "acting_class_teacher_no_delete"],
    ["teacher_remark", "teacher_remark_no_delete"],
    ["student_remark", "student_remark_no_delete"],
    ["student_absence", "student_absence_no_delete"],
    ["leave_request", "leave_request_no_delete"],
    ["report_card", "report_card_no_delete"],
    ["division_timetable", "division_timetable_no_delete"],
    ["circular", "circular_no_delete"],
    ["family_request", "family_request_no_delete"],
    ["bus_place", "bus_place_no_delete"],
    ["transport_note", "transport_note_no_change"],
    ["transport_request", "transport_request_no_delete"],
    ["bus_route", "bus_route_no_delete"],
    ["bus_crew_turn", "bus_crew_turn_no_delete"],
    ["bus_crew", "bus_crew_no_delete"],
    ["bus_institution", "bus_institution_no_delete"],
    ["bus", "bus_no_delete"],
    ["staff_leave", "staff_leave_no_delete"],
    ["staff_warning", "staff_warning_no_delete"],
    ["book_party", "book_party_guard"],
    ["number_counter", "number_counter_guard"],
    ["certificate_counter", "certificate_counter_guard"],
    ...SALARY_GUARDS,
  ] as const;
  for (const [t, g] of guards)
    await tx.execute(sql`alter table ${sql.identifier(t)} disable trigger ${sql.identifier(g)}`);
  for (const t of [
    emailSend, // a mail names its slip, document, form or student
    // the salaries name their items in the books, so they go first; adjustments once no month is finalized
    salaryPaid,
    salaryAdvancePart,
    salaryPart,
    salaryLine,
    salaryRun,
    salaryAdjustment,
    salaryAdvance,
    appraisal,
    actingClassTeacher, // names its leave and its person
    teacherRemark, // names its person
    studentRemark, // names its enrolment, deleted below
    studentAbsence, // names its enrolment and its request
    leaveRequest,
    reportCard, // names its enrolment
    divisionTimetable, // its file is of test data; the division stays
    circularRead,
    familyCircularRead,
    circularAudience,
    circular, // named by the two before it
    familyRequest, // names its family and a student
    busPlace, // names its enrolment, deleted below, and its route
    transportNote,
    transportRequest, // names its enrolment and area
    busRouteArea,
    busRoute, // names its bus and who uses it
    busCrewTurn,
    busCrew, // names its staff member, deleted below
    busInstitution,
    busPosition, // names its bus; the phones' codes are on the buses
    bus,
    reRegistration, // names its student, enrolment and form
    staffLeave, // the holidays stay, as HR's other lists
    staffWarning,
    receiptFlag,
    bankMatchLine,
    bankMatch,
    bookLine,
    bookEntryCheck,
    vatSettledMonth,
    bookEntry,
    bookItem,
    bookParty,
    bookSetAside,
    dayCount,
    dayCloseBox,
    dayCloseCollector,
    dayClose,
    monthClose,
    books,
  ])
    await tx.delete(t).where(sql`true`);
  await tx.delete(documentPrint).where(sql`true`);
  await tx.delete(document).where(sql`true`);
  await tx.delete(termEntry).where(sql`true`);
  await tx.delete(feeChangeNote).where(sql`true`);
  await tx.delete(refundRequest).where(sql`true`); // names its refund and its enrolment
  await tx.delete(refund).where(sql`true`); // after the entries, documents and requests that name it
  await tx.delete(payment).where(sql`true`);
  await tx.delete(onlinePaymentPart).where(sql`true`);
  await tx.delete(onlinePayment).where(sql`true`); // after the payments that name it
  await tx.delete(nomodEvent).where(sql`true`);
  await tx.delete(payLink).where(sql`true`);
  await tx.delete(issuedNumber).where(sql`true`); // the numbers those had
  await tx.delete(numberCounter).where(sql`true`); // numbering restarts at each year's first number, which stays
  await tx.delete(certificateCounter).where(sql`true`); // and the leaving certificates' from 1
  for (const [t, g] of guards)
    await tx.execute(sql`alter table ${sql.identifier(t)} enable trigger ${sql.identifier(g)}`);
  // the years stay, their re-registration windows do not: one left open from a trial would mail the real families; nor
  // does the mark of the night that ended one, or the real children of that year would never be completed
  await tx
    .update(academicYear)
    .set({ reregOpens: null, reregCloses: null, reregOpenedAt: null, closedAt: null })
    .where(or(isNotNull(academicYear.reregOpens), isNotNull(academicYear.closedAt)));
  await tx.delete(enrolment).where(sql`true`);
  await tx.delete(guardian).where(sql`true`);
  await tx.delete(familyBellRead).where(sql`true`);
  await tx.delete(familyLink).where(sql`true`);
  await tx.delete(familyLogin).where(sql`true`);
  // the families' sign-ins, by the address only they have (`signInAddress`): one no login holds goes too, never a staff one
  await tx.execute(sql`delete from auth.users where email like 'family-%@parents.raiz.invalid'`);
  // One statement: a student names the form that made it and a form its sibling student, and these foreign keys
  // (NO ACTION) are checked at the statement's end, when both are gone.
  await tx.execute(sql`with forms as (delete from ${application}) delete from ${student}`);
  await tx.delete(family).where(sql`true`); // after the students who name it
  await tx.delete(feePlan).where(sql`true`); // lines and discounts cascade
  // the staff records: the logins, the class teachers' bare names and HR's lists stay, as the other masters
  const records = (
    await tx
      .selectDistinct({ id: staffEmployment.staffId })
      .from(staffEmployment)
      .where(isNotNull(staffEmployment.joinedOn))
  ).map((r) => r.id);
  await tx
    .update(division)
    .set({ classTeacherId: null, classTeacherSince: null })
    .where(inArray(division.classTeacherId, records));
  await tx.delete(hrStart).where(sql`true`); // the real staff are joined to the logins again (HR setup)
  await tx.delete(staffFile).where(sql`true`);
  await tx.delete(staffExpiryMail).where(sql`true`);
  await tx.delete(staffSalary).where(sql`true`); // allowances cascade
  await tx.delete(staffEmployment).where(inArray(staffEmployment.staffId, records));
  await tx.delete(staffMember).where(inArray(staffMember.id, records));
  return before;
}

/** The buckets that hold only what forms, students, staff records and buses have: photos, documents and staged files. */
export const FORM_BUCKETS = ["photos", "documents", "uploads", "staff-files", "teachers", "transport"] as const;

/**
 * Every object in the form's buckets (every photo version a document printed, every document, every staged file).
 * Not emptyBucket: that only queues the job ("may take up to an hour"). Storage removes at most 1,000 per call.
 * shortcut: a form submitted during the wipe keeps its row but loses its files; fine only before go-live.
 */
export async function removeFiles(exec: Db | Tx): Promise<number> {
  let count = 0;
  for (const bucket of FORM_BUCKETS) {
    const names = (
      await exec.execute<{ name: string }>(sql`select name from storage.objects where bucket_id = ${bucket}`)
    ).map((r) => r.name);
    for (let i = 0; i < names.length; i += 1000) {
      const { error } = await supabaseAdmin()
        .storage.from(bucket)
        .remove(names.slice(i, i + 1000));
      if (error) throw new Error(`The rows are wiped, not all files (${error.message}): run again with --wipe 0.`);
    }
    count += names.length;
  }
  return count;
}

const show = (c: Counts) =>
  `${c.applications} applications, ${c.students} students, ${c.families} families, ${c.guardians} guardians, ${c.familyLogins} family logins, ${c.familyRequests} family requests, ${c.enrolments} enrolments, ` +
  `${c.feePlans} fee plans, ${c.documents} documents, ${c.payments} payments, ${c.onlinePayments} online payments, ${c.refunds} refunds, ${c.termEntries} term entries, ${c.feeNotes} fee change notes, ${c.prints} prints, ${c.emails} emails, ${c.bookEntries} entries in the books, ${c.staffRecords} staff records, ${c.buses} buses, ${c.files} files (photos and documents), ${c.counters} number counters`;

/** The whole run. Exported so the tests can drive it. */
export async function main(argv: string[]): Promise<void> {
  process.env.SUPABASE_PUBLISHABLE_KEY ??= "not-used-by-this-script"; // lib/env requires it
  const { values } = parseArgs({
    args: argv,
    strict: true,
    options: { confirm: { type: "string" }, wipe: { type: "string" } },
  });
  checkTarget(process.env.SUPABASE_URL ?? "", process.env.DATABASE_URL ?? "", values.confirm);

  if (values.wipe === undefined) {
    console.log(`Found ${show(await countTestData(db()))}.`);
    console.log("Nothing changed. To wipe all of it, run again with --wipe <the number of applications above>.");
    return;
  }
  const expected = Number(values.wipe);
  if (!/^\d+$/.test(values.wipe) || !Number.isSafeInteger(expected))
    throw new Error("--wipe takes the number of applications the dry run showed, like --wipe 12.");

  const before = await withActor(null, REASON, (tx) => wipeIn(tx, expected));
  await removeFiles(db());
  console.log(`Wiped ${show(before)}.`);
  console.log(`Left: ${show(await countTestData(db()))}.`);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  main(process.argv.slice(2))
    .then(() => process.exit(0))
    .catch((e: unknown) => {
      console.error("wipe-test-data failed:", e instanceof Error ? e.message : e);
      process.exit(1);
    });
}
