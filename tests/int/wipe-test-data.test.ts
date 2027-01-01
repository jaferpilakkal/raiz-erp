import "./setup";
import { rolesFor } from "./users";
import { and, eq, isNotNull, isNull, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { db, type Db, type Tx } from "@/lib/db/client";
import { studentFees } from "@/lib/db/collection";
import {
  bookEntry,
  bookItem,
  bookLine,
  bookParty,
  bookSetAside,
  bus,
  busCrew,
  busCrewTurn,
  busInstitution,
  busPlace,
  busPosition,
  busRoute,
  busRouteArea,
  area,
  changeLog,
  dayCount,
  division,
  circular,
  circularAudience,
  circularRead,
  familyRequest,
  divisionTimetable,
  familyLogin,
  institution,
  leaveRequest,
  refund,
  refundRequest,
  reportCard,
  staffEmployment,
  staffLeave,
  staffMember,
  staffWarning,
  enrolment,
  studentAbsence,
  studentRemark,
  teacherRemark,
  transportNote,
  transportRequest,
  vatSettledMonth,
} from "@/lib/db/schema";
import { withActor } from "@/lib/db/with-actor";
import { collectInput, feeLinesInput, refundInput } from "@/lib/validators/collection";
import { saveFeeLines } from "@/lib/workflows/collection/fees";
import { collectPayment } from "@/lib/workflows/collection/collect";
import { recordPrint } from "@/lib/workflows/collection/print";
import { approveApplication } from "@/lib/workflows/approve";
import { useTransport } from "@/lib/email/mailer";
import { claimInvitation } from "@/lib/workflows/family/login";
import { sendEmail } from "@/lib/workflows/email";
import { refundOverpaid } from "@/lib/workflows/collection/money";
import { takeNumber } from "@/lib/workflows/collection/numbers";
import { countTestData, main, REASON, removeFiles, wipeIn } from "@/scripts/ops/wipe-test-data";
import type { AuthUser } from "@/lib/authz";
import { cleanBooks, closeMonthOf, testBooks, yearAt, type TestBooks } from "./books";
import { code, fixtures, gradeId, OFFICER, RLC, YEAR, dropDivisions } from "./forms";
import { cleanStaff, insertStaff, personOf, testStaff } from "./staff";
import { clearNumbers } from "./money";
import { cleanPlaces, rider } from "./riders";
import { ten } from "@/tests/factories";

// The pre-go-live wipe (docs/runbooks/go-live.md B9, B11): every form and what it made goes; masters, staff, divisions
// and the audit log stay. The wipe itself runs in a transaction that is rolled back, so other tests keep their data.
// Storage is a stand-in (CI has no real service key): it records what each call would remove.
const { removed } = vi.hoisted(() => ({ removed: [] as { bucket: string; names: string[] }[] }));
vi.mock("@/lib/auth/supabase", async (real) => ({
  ...(await real<typeof import("@/lib/auth/supabase")>()),
  supabaseAdmin: () => ({
    storage: {
      from: (bucket: string) => ({
        remove: async (names: string[]) => {
          removed.push({ bucket, names });
          return { data: names.map((name) => ({ name })), error: null };
        },
      }),
    },
  }),
}));

const KEPT = [
  "institution",
  "academic_year",
  "grade",
  "next_grade",
  "area",
  "tuition_rate",
  "transport_rate",
  "fee_type",
  "fee_type_amount",
  "division",
  "hr_list_item",
  "user_profile",
  "staff_access",
  "export_log",
  "unlock_event",
  "book_account",
];
const rows = async (exec: Db | Tx, table: string) =>
  (
    await exec.execute<{ n: number }>(
      sql`select count(*)::int as n from ${sql.join(
        table.split(".").map((t) => sql.identifier(t)),
        sql`.`,
      )}`,
    )
  )[0].n;
const keptCounts = async (exec: Db | Tx) =>
  Object.fromEntries(await Promise.all(KEPT.map(async (t) => [t, await rows(exec, t)])));
const earlierAudit = (exec: Db | Tx) =>
  exec.execute<{ n: number }>(sql`select count(*)::int as n from change_log where reason is distinct from ${REASON}`);

class Rollback extends Error {}
const f = fixtures("Wipe");
let approved: string;
let signIn: string; // the family's own sign-in in auth.users
const receipt = (tx: Tx) => takeNumber(tx, { institutionId: RLC, kind: "receipt", on: "2027-05-01" });

const SUPER: AuthUser = { id: OFFICER, ...rolesFor("super_admin", []), isActive: true, institutionIds: [] };
const COLLECTOR: AuthUser = {
  id: OFFICER,
  ...rolesFor("admission_officer", [RLC]),
  isActive: true,
  institutionIds: [RLC],
};
let trn: string | null;
let enrolmentId: string;
let classOf: string;
let busId: string;
let accounts: TestBooks; // another institution's started books, with a bill in them
const setTrn = (v: string | null) =>
  withActor(OFFICER, "test", (tx) => tx.update(institution).set({ trn: v }).where(eq(institution.id, RLC)));

beforeAll(async () => {
  approved = await f.submit({ fatherEmail: "father.wipe@example.com" });
  useTransport({ sendMail: async () => {} }); // a mail's row, as the form's receipt leaves (it goes nowhere)
  await sendEmail({ kind: "form_received", applicationId: approved }, null);
  useTransport(null);
  await f.confirm(approved);
  expect(code(await approveApplication(OFFICER, approved))).toBe("ok"); // a student, an enrolment, a plan, a letter
  // and the family's login, with its link and the sign-in a chosen password makes
  const [{ familyId, email }] = await db().execute<{ familyId: string; email: string }>(
    sql`select f.id as "familyId", f.login_email as email from student s join family f on f.id = s.family_id where s.created_from_application_id = ${approved}`,
  );
  expect(await claimInvitation(familyId, email)).not.toBeNull();
  await db().insert(familyRequest).values({ familyId, about: "contacts", ask: "WIPE", askedBy: OFFICER });
  [{ id: signIn }] = await db().execute<{ id: string }>(
    sql`insert into auth.users (id, email, aud, role) values (gen_random_uuid(), ${`family-${familyId}@parents.raiz.invalid`}, 'authenticated', 'authenticated') returning id`,
  );
  await db().update(familyLogin).set({ userId: signIn }).where(eq(familyLogin.familyId, familyId));
  // and a payment with its entries, its receipt and a print of it
  [{ trn }] = await db().select({ trn: institution.trn }).from(institution).where(eq(institution.id, RLC));
  await setTrn("100000000000003"); // fictional
  [{ id: enrolmentId }] = await db().execute<{ id: string }>(
    sql`select id from enrolment where application_id = ${approved}`,
  );
  const paid = await collectPayment(
    COLLECTOR,
    collectInput.parse({ enrolmentId, amount: 500, mode: "pos", reference: "WIPE-1", receivedOn: "2027-05-01" }),
    "2027-05-01",
    new Date("2027-05-01T10:00:00+04:00"),
  );
  if (!paid.ok) throw new Error(paid.code);
  await recordPrint(COLLECTOR, paid.documentId, "print", async () => null);
  // and an online payment with its part, the event that reported it and a payment link
  const [{ online }] = await db().execute<{ online: string }>(sql`
    insert into online_payment (institution_id, family_id, what, amount_fils, source)
    values (${RLC}, ${familyId}, 'all', 10000, 'login') returning id as online`);
  await db().execute(sql`
    insert into online_payment_part (online_payment_id, institution_id, enrolment_id, academic_year_id, amount)
    select ${online}, institution_id, id, academic_year_id, 100 from enrolment where id = ${enrolmentId}`);
  await db().execute(
    sql`insert into nomod_event (institution_id, event_id, type) values (${RLC}, 'WIPE', 'charge.completed')`,
  );
  await db().execute(sql`
    insert into pay_link (token_hash, enrolment_id, institution_id, academic_year_id, what, until, created_by)
    select 'WIPE', id, institution_id, academic_year_id, 'all', now(), ${OFFICER} from enrolment where id = ${enrolmentId}`);
  await f.submit();
  // a note from a real F2 save (a one-time fee after a payment, so with its reason)
  const [{ version }] = await db().execute<{ version: number }>(
    sql`select p.version from fee_plan p join enrolment e on e.fee_plan_id = p.id where e.id = ${enrolmentId}`,
  );
  const saved = await saveFeeLines(
    COLLECTOR,
    feeLinesInput.parse({
      enrolmentId,
      version,
      add: { type: "particular", label: "WIPE fee", basis: "one_time", amount: 10 },
      reason: "WIPE reason",
    }),
    "2027-05-02",
  );
  expect(saved).toMatchObject({ ok: true });
  // a refund: pay Term 1 in full with the 10 in it, untick April's tuition, and the super admin refunds what is then overpaid
  const extra = await collectPayment(
    COLLECTOR,
    collectInput.parse({ enrolmentId, amount: 2690, mode: "cash", receivedOn: "2027-05-02" }),
    "2027-05-02",
    new Date("2027-05-02T10:00:00+04:00"),
  );
  if (!extra.ok) throw new Error(extra.code);
  const [{ id: feeLineId }] = await db().execute<{ id: string }>(
    sql`select l.id from fee_plan_line l join enrolment e on e.fee_plan_id = l.fee_plan_id
        where e.id = ${enrolmentId} and l.kind = 'tuition'`,
  );
  const [{ version: v2 }] = await db().execute<{ version: number }>(
    sql`select p.version from fee_plan p join enrolment e on e.fee_plan_id = p.id where e.id = ${enrolmentId}`,
  );
  expect(
    await saveFeeLines(
      COLLECTOR,
      feeLinesInput.parse({
        enrolmentId,
        version: v2,
        rows: [{ id: feeLineId, mask: ten(1023 & ~1) }],
        reason: "WIPE undo",
      }),
      "2027-05-03",
    ),
  ).toMatchObject({ ok: true });
  const over = (await studentFees(SUPER, enrolmentId, "2027-05-03"))!.terms.find((t) => t.overpaid > 0)!;
  const refunded = await refundOverpaid(
    SUPER,
    refundInput("2027-05-03").parse({
      enrolmentId,
      term: over.n,
      amount: over.overpaid,
      refundedOn: "2027-05-03",
      mode: "cash",
      reference: "",
      reason: "WIPE refund",
    }),
    "2027-05-03",
  );
  expect(refunded).toMatchObject({ ok: true });
  // a decided refund request, which names both the refund and the enrolment (the owner's changes of 8 Dec 2026)
  const [paidBack] = await db().select().from(refund).where(eq(refund.enrolmentId, enrolmentId));
  await withActor(OFFICER, "test", (tx) =>
    tx.insert(refundRequest).values({
      enrolmentId,
      institutionId: RLC,
      academicYearId: paidBack!.academicYearId,
      term: paidBack!.term,
      amount: paidBack!.amount,
      reason: "WIPE request",
      requestedBy: OFFICER,
      status: "approved",
      decidedBy: OFFICER,
      decidedAt: new Date(),
      refundId: paidBack!.id,
    }),
  );
  await withActor(OFFICER, "test", receipt); // a counter row, as a payment would leave
  accounts = await testBooks("BKW", "2027-05-01");
  const teacher = await personOf(await testStaff(accounts.id)); // a staff record, with a division
  await withActor(OFFICER, "test", (tx) =>
    insertStaff(tx, { institutionId: accounts.id, fullName: "Ms. Wipe Example" }),
  );
  const ownYear = await yearAt(accounts.id);
  classOf = await withActor(OFFICER, "test", async (tx) => {
    const at = {
      institutionId: accounts.id,
      academicYearId: ownYear,
      programId: sql`(select id from program where institution_id = ${accounts.id})`,
      gradeId: await gradeId("GRADE-7", accounts.id),
    };
    const [d] = await tx.insert(division).values({ ...at, name: "WIPE", capacity: 10, classTeacherId: teacher, classTeacherSince: "2027-04-01" }).returning({ id: division.id }); // prettier-ignore
    return d.id;
  });
  await withActor(OFFICER, "test", async (tx) => {
    const own = { institutionId: accounts.id };
    const [bill] = await tx
      .insert(bookItem)
      .values({ ...own, accountId: accounts.account.bills!, side: -1, what: "WIPE bill", openedOn: "2027-05-01" })
      .returning();
    const [entry] = await tx
      .insert(bookEntry)
      .values({ ...own, kind: "bill", entryDate: "2027-05-01", what: "WIPE bill", createdBy: OFFICER })
      .returning();
    await tx.insert(bookLine).values([
      { ...own, entryId: entry!.id, accountId: accounts.account.refund!, amountFils: 100 },
      { ...own, entryId: entry!.id, accountId: accounts.account.bills!, itemId: bill!.id, amountFils: -100 },
    ]);
    await tx.insert(bookParty).values({ ...own, kind: "outside", name: "WIPE Supplier" });
    const [job] = await tx
      .select()
      .from(staffEmployment)
      .where(eq(staffEmployment.institutionId, accounts.id))
      .limit(1);
    await tx.insert(staffLeave).values({ employmentId: job!.id, fromDate: "2027-05-03", toDate: "2027-05-03" });
    await tx.insert(staffWarning).values({ employmentId: job!.id, givenOn: "2027-05-04", reason: "Late" });
    await tx.insert(teacherRemark).values({ ...own, staffId: teacher, kind: "remark", text: "WIPE", addedBy: OFFICER });
    const [child] = await tx.select().from(enrolment).where(eq(enrolment.id, enrolmentId));
    await tx.insert(studentRemark).values({
      enrolmentId,
      institutionId: child!.institutionId,
      academicYearId: child!.academicYearId,
      kind: "remark",
      text: "WIPE",
      addedBy: OFFICER,
    });
    const day = { enrolmentId, institutionId: child!.institutionId, academicYearId: child!.academicYearId };
    const [asked] = await tx
      .insert(leaveRequest)
      .values({
        ...day,
        fromDate: "2027-05-03",
        toDate: "2027-05-03",
        reason: "WIPE",
        askedBy: OFFICER,
        outcome: "approved",
        answeredBy: OFFICER,
        answeredAt: new Date(),
      }) // prettier-ignore
      .returning({ id: leaveRequest.id });
    await tx.insert(studentAbsence).values({ ...day, day: "2027-05-03", requestId: asked.id, recordedBy: OFFICER });
    const file = (at: string) => ({
      path: `${at}/${crypto.randomUUID()}.pdf`,
      fileName: "wipe.pdf",
      uploadedBy: OFFICER,
    });
    await tx.insert(reportCard).values({ ...day, term: 1, ...file(day.institutionId) });
    await tx.insert(divisionTimetable).values({ ...own, divisionId: classOf, ...file(own.institutionId) });
    const at = { institutionId: day.institutionId, academicYearId: day.academicYearId };
    const [notice] = await tx
      .insert(circular)
      .values({ ...at, readers: "parents", sender: "academic", title: "WIPE", text: "WIPE", postedBy: OFFICER })
      .returning({ id: circular.id });
    await tx.insert(circularAudience).values({ ...at, circularId: notice.id, gradeId: child!.gradeId });
    await tx.insert(circularRead).values({ circularId: notice.id, userId: OFFICER });
  });
  // a bus with its crew and a route, of that other institution, and a child with a place on it and a note
  const [own] = await db().select({ id: area.id }).from(area).where(eq(area.institutionId, accounts.id));
  const child = await rider(accounts.id, own!.id);
  await withActor(OFFICER, "test", async (tx) => {
    const own = { institutionId: accounts.id };
    const [made] = await tx
      .insert(bus)
      .values({
        number: "WIPE",
        plate: `WIPE ${accounts.id}`,
        seats: 22,
        addedBy: OFFICER,
        phoneCodeHash: accounts.id,
        phoneCodeAt: new Date(),
      }) // prettier-ignore
      .returning({ id: bus.id });
    busId = made!.id;
    await tx.insert(busInstitution).values({ ...own, busId });
    await tx.insert(busPosition).values({ busId, at: new Date(), lat: 24.3, lng: 54.6 });
    const [driver] = await tx
      .insert(busCrew)
      .values({ role: "driver", fullName: "WIPE Driver", mobile: "+971500000207", staffId: teacher })
      .returning({ id: busCrew.id });
    await tx.insert(busCrewTurn).values({ busId, crewId: driver!.id, role: "driver", fromDay: "2027-05-01" });
    const [route] = await tx
      .insert(busRoute)
      .values({ ...own, busId, name: "WIPE", addedBy: OFFICER })
      .returning({ id: busRoute.id });
    const [where] = await tx.select({ id: area.id }).from(area).where(eq(area.institutionId, accounts.id));
    await tx.insert(busRouteArea).values({ ...own, routeId: route!.id, areaId: where!.id });
    const [e] = await tx.select().from(enrolment).where(eq(enrolment.id, child));
    await tx.insert(busPlace).values({
      ...own,
      enrolmentId: child,
      academicYearId: e!.academicYearId,
      routeId: route!.id,
      areaId: where!.id,
      position: 1,
      firstDay: "2027-05-01",
      addedBy: OFFICER,
    });
    await tx.insert(transportNote).values({ enrolmentId: child, summary: "WIPE", createdBy: OFFICER });
    await tx.insert(transportRequest).values({
      ...own,
      enrolmentId: child,
      academicYearId: e!.academicYearId,
      kind: "stop",
      months: 1,
      askedBy: OFFICER,
    });
  });
  // the child's re-registration row, and this year's window left open from a trial
  await db().execute(sql`
    insert into re_registration (student_id, enrolment_id, academic_year_id, institution_id)
    select student_id, id, academic_year_id, institution_id from enrolment where id = ${enrolmentId}`);
  await db().execute(sql`
    update academic_year set rereg_opens = '2027-01-10', rereg_closes = '2027-02-10', rereg_opened_at = now(),
      closed_at = now()
    where id = ${YEAR}`);
  // the numbers of the leaving certificates made on test data
  await db().execute(sql`insert into certificate_counter (institution_id, last) values (${RLC}, 1)
    on conflict (institution_id) do nothing`);
  // a month whose VAT was paid
  await closeMonthOf(accounts, "2027-05");
  await withActor(OFFICER, "test", async (tx) => {
    const own = { institutionId: accounts.id };
    const [paid] = await tx
      .insert(bookEntry)
      .values({ ...own, kind: "vat_paid", entryDate: "2027-06-01", what: "WIPE VAT", createdBy: OFFICER })
      .returning();
    await tx.insert(bookLine).values([
      { ...own, entryId: paid!.id, accountId: accounts.account.vat_difference!, amountFils: 100 },
      { ...own, entryId: paid!.id, accountId: accounts.account.cash!, amountFils: -100 },
    ]);
    await tx.insert(vatSettledMonth).values({ ...own, month: "2027-05-01", entryId: paid!.id });
    // a count sent to the super admin, and cash set aside
    await tx
      .insert(dayCount)
      .values({ ...own, day: "2027-06-01", counted: {}, sentBy: OFFICER, sentAt: new Date("2027-06-01T12:00:00Z") });
    const aside = { accountId: accounts.account.cash!, fromDay: "2027-06-01", amountFils: 100, note: "WIPE" };
    await tx.insert(bookSetAside).values({ ...own, ...aside, createdBy: OFFICER });
  });
}, 30_000);
afterAll(async () => {
  await db().transaction(async (tx) => {
    await tx.execute(sql`set local session_replication_role = replica`); // never deleted
    await tx.execute(sql`delete from division_timetable where division_id = ${classOf}`);
  });
  await dropDivisions([classOf]);
  await cleanPlaces([accounts.id]);
  await db().transaction(async (tx) => {
    await tx.execute(sql`set local session_replication_role = replica`); // never deleted
    for (const t of ["bus_route_area", "bus_route"])
      await tx.execute(sql`delete from ${sql.identifier(t)} where institution_id = ${accounts.id}`);
    await tx.execute(sql`delete from bus_crew_turn where bus_id = ${busId}`);
    await tx.execute(sql`delete from bus_crew where full_name = 'WIPE Driver'`);
    await tx.execute(sql`delete from bus_institution where bus_id = ${busId}`);
    await tx.execute(sql`delete from bus_position where bus_id = ${busId}`);
    await tx.execute(sql`delete from bus where id = ${busId}`);
  });
  await cleanStaff([accounts.id]);
  await cleanBooks([accounts.id]);
  await db().transaction(async (tx) => {
    await tx.execute(sql`set local session_replication_role = replica`); // money rows are insert-only by trigger
    await tx.execute(
      sql`delete from document_print where document_id in (select id from document where enrolment_id = ${enrolmentId})`,
    );
    await tx.execute(sql`delete from term_entry where enrolment_id = ${enrolmentId}`);
    await tx.execute(sql`delete from re_registration where enrolment_id = ${enrolmentId}`);
    await tx.execute(sql`delete from student_remark where enrolment_id = ${enrolmentId}`);
    await tx.execute(sql`delete from student_absence where enrolment_id = ${enrolmentId}`);
    await tx.execute(sql`delete from report_card where enrolment_id = ${enrolmentId}`);
    for (const t of ["circular_read", "circular_audience"])
      await tx.execute(
        sql`delete from ${sql.identifier(t)} where circular_id in (select id from circular where title = 'WIPE')`,
      );
    await tx.execute(sql`delete from circular where title = 'WIPE'`);
    await tx.execute(sql`delete from leave_request where enrolment_id = ${enrolmentId}`);
    await tx.execute(sql`delete from refund_request where enrolment_id = ${enrolmentId}`);
    await tx.execute(sql`delete from refund where enrolment_id = ${enrolmentId}`);
    await tx.execute(sql`delete from fee_change_note where enrolment_id = ${enrolmentId}`);
    await tx.execute(sql`delete from document where enrolment_id = ${enrolmentId}`);
    await tx.execute(sql`delete from payment where enrolment_id = ${enrolmentId}`);
    await tx.execute(sql`delete from online_payment_part where enrolment_id = ${enrolmentId}`);
    await tx.execute(sql`delete from online_payment where status = 'waiting' and amount_fils = 10000`);
    await tx.execute(sql`delete from nomod_event where event_id = 'WIPE'`);
    await tx.execute(sql`delete from pay_link where token_hash = 'WIPE'`);
  });
  await db().execute(sql`delete from auth.users where id = ${signIn}`);
  await db().execute(sql`update academic_year set rereg_opens = null, rereg_closes = null, rereg_opened_at = null,
    closed_at = null where id = ${YEAR}`);
  await f.cleanup();
  await setTrn(trn);
  await clearNumbers(RLC);
});

describe("wiping the test data before go-live", () => {
  it("a dry run only counts", async () => {
    const before = await countTestData(db());
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    await main([]);
    expect(log.mock.calls.flat().join("\n")).toContain(`${before.applications} applications`);
    log.mockRestore();
    expect(await countTestData(db())).toEqual(before);
    expect(removed).toEqual([]);
  });

  it("refuses a count other than the one the dry run showed, and changes nothing", async () => {
    const before = await countTestData(db());
    await expect(main(["--wipe", String(before.applications + 1)])).rejects.toThrow(/nothing was wiped/);
    await expect(main(["--wipe", "all"])).rejects.toThrow(/number of applications/);
    expect(await countTestData(db())).toEqual(before);
    expect(removed).toEqual([]);
  });

  it("removes every form, student, enrolment, fee plan, document and number counter; keeps masters, staff and the audit log", async () => {
    const before = await countTestData(db());
    const kept = await keptCounts(db());
    expect(before.applications).toBeGreaterThanOrEqual(2);
    expect(before.families).toBeGreaterThanOrEqual(1);
    expect(before.familyLogins).toBeGreaterThanOrEqual(1);
    expect(before.familyRequests).toBeGreaterThanOrEqual(1);
    const users = await rows(db(), "auth.users");
    const [{ n: familySignIns }] = await db().execute<{ n: number }>(
      sql`select count(*)::int as n from auth.users where email like 'family-%@parents.raiz.invalid'`,
    );
    expect(before.counters).toBeGreaterThanOrEqual(1);
    expect(before.documents).toBeGreaterThanOrEqual(1);
    expect(before.payments).toBeGreaterThanOrEqual(1);
    expect(before.refunds).toBeGreaterThanOrEqual(1);
    expect(before.termEntries).toBeGreaterThanOrEqual(1);
    expect(before.prints).toBeGreaterThanOrEqual(1);
    expect(before.feeNotes).toBeGreaterThanOrEqual(1);
    expect(before.emails).toBeGreaterThanOrEqual(1);
    expect(before.bookEntries).toBeGreaterThanOrEqual(1);
    expect(before.staffRecords).toBeGreaterThanOrEqual(1);
    expect(before.buses).toBeGreaterThanOrEqual(1);
    expect(await rows(db(), "re_registration")).toBeGreaterThanOrEqual(1);
    expect(await rows(db(), "bus_place")).toBeGreaterThanOrEqual(1);
    expect(await rows(db(), "bus_position")).toBeGreaterThanOrEqual(1);
    expect(await rows(db(), "transport_note")).toBeGreaterThanOrEqual(1);
    expect(await rows(db(), "transport_request")).toBeGreaterThanOrEqual(1);
    const names = await db().$count(staffMember, isNull(staffMember.iban)); // nobody is employed without one
    const [{ n: audit }] = await earlierAudit(db());

    await expect(
      withActor(null, REASON, async (tx) => {
        expect(await wipeIn(tx, before.applications)).toEqual(before);
        expect(await countTestData(tx)).toEqual({
          ...before,
          applications: 0,
          students: 0,
          families: 0,
          guardians: 0,
          familyLogins: 0,
          familyRequests: 0,
          enrolments: 0,
          feePlans: 0,
          documents: 0,
          payments: 0,
          onlinePayments: 0,
          refunds: 0,
          termEntries: 0,
          feeNotes: 0,
          prints: 0,
          emails: 0,
          bookEntries: 0,
          staffRecords: 0,
          buses: 0,
          counters: 0,
        });
        expect(await receipt(tx)).toBe("RLC-T1-2027-0001"); // numbering restarts at the year's first number
        expect(await keptCounts(tx)).toEqual(kept);
        // the families' sign-ins go, and no staff one with them
        expect(await rows(tx, "family_link")).toBe(0);
        expect(await rows(tx, "auth.users")).toBe(users - familySignIns);
        expect(await tx.execute(sql`select 1 from auth.users where id = ${signIn}`)).toHaveLength(0);
        expect(await tx.execute(sql`select 1 from auth.users where id = ${OFFICER}`)).toHaveLength(1);
        expect(await tx.$count(staffMember)).toBe(names); // the bare names alone; their division stays without one
        expect(await tx.$count(staffEmployment, isNotNull(staffEmployment.joinedOn))).toBe(0);
        expect((await tx.select().from(division).where(eq(division.id, classOf)))[0].classTeacherId).toBeNull();
        for (const t of [
          "fee_plan_line",
          "staff_salary",
          "staff_salary_allowance",
          "staff_file",
          "discount",
          "refund_request",
          "online_payment_part",
          "nomod_event",
          "pay_link",
          "issued_number",
          "books",
          "book_line",
          "book_item",
          "book_party",
          "book_set_aside",
          "day_count",
          "vat_settled_month",
          "acting_class_teacher",
          "staff_leave",
          "staff_warning",
          "teacher_remark",
          "student_remark",
          "student_absence",
          "leave_request",
          "report_card",
          "division_timetable",
          "bus_place",
          "transport_note",
          "transport_request",
          "bus_route_area",
          "bus_route",
          "bus_crew_turn",
          "bus_crew",
          "bus_institution",
          "bus_position",
          "re_registration",
          "certificate_counter",
          "guardian",
          "family",
        ])
          expect(await rows(tx, t)).toBe(0);
        // the year stays (`kept`), its re-registration window and the mark of its last night do not
        const [window] = await tx.execute(
          sql`select rereg_opens, rereg_closes, rereg_opened_at, closed_at from academic_year where id = ${YEAR}`,
        );
        expect(window).toEqual({ rereg_opens: null, rereg_closes: null, rereg_opened_at: null, closed_at: null });
        // the audit log keeps every earlier row and records each delete as the wipe's
        expect((await earlierAudit(tx))[0].n).toBe(audit);
        const mine = await tx
          .select({ reason: changeLog.reason, actor: changeLog.actorUserId })
          .from(changeLog)
          .where(
            and(eq(changeLog.tableName, "application"), eq(changeLog.rowId, approved), eq(changeLog.action, "delete")),
          );
        expect(mine).toEqual([{ reason: REASON, actor: null }]);
        // every document version's delete too (Codex, PR #29), and the guard that refuses it is back on
        const [{ n: docs }] = await tx.execute<{ n: number }>(
          sql`select count(*)::int as n from change_log where table_name = 'document' and action = 'delete' and reason = ${REASON}`,
        );
        expect(docs).toBe(before.documents);
        const [{ on }] = await tx.execute<{ on: string }>(
          sql`select tgenabled as on from pg_trigger where tgname = 'document_no_change'`,
        );
        expect(on).toBe("O");
        // every money guard is back on: a later change to a payment is refused
        const guards = await tx.execute<{ on: string }>(
          sql`select tgenabled as on from pg_trigger where tgname in ('document_print_no_change', 'term_entry_no_change', 'fee_change_note_no_change', 'refund_no_change', 'payment_guard', 'issued_number_no_change', 'email_send_no_change',
            'books_no_change', 'book_entry_no_change', 'book_line_no_change', 'book_item_guard', 'vat_month_guard', 'book_set_aside_no_change', 'day_count_no_change',
            'book_party_guard', 'number_counter_guard', 'certificate_counter_guard', 'staff_leave_no_delete', 'staff_warning_no_delete',
            'acting_class_teacher_no_delete', 'teacher_remark_no_delete', 'student_remark_no_delete',
            'student_absence_no_delete', 'leave_request_no_delete',
            'report_card_no_delete', 'division_timetable_no_delete', 'bus_no_delete', 'bus_institution_no_delete',
            'bus_crew_no_delete', 'bus_crew_turn_no_delete', 'bus_route_no_delete', 'bus_place_no_delete',
            'transport_note_no_change', 'transport_request_no_delete')`,
        );
        expect(guards.map((g) => g.on)).toEqual(Array(34).fill("O"));
        throw new Rollback();
      }),
    ).rejects.toThrow(Rollback);
    expect(await countTestData(db())).toEqual(before);
  });

  it("removes every object of the photos, documents and uploads buckets, 1,000 per call, and none of another bucket", async () => {
    const fake = Array.from({ length: 1001 }, (_, i) => `applications/wipe-test-${i}/photo.jpg`);
    await expect(
      db().transaction(async (tx) => {
        await tx.execute(
          sql`insert into storage.objects (bucket_id, name)
              select 'photos', 'applications/wipe-test-' || i || '/photo.jpg' from generate_series(0, 1000) i`,
        );
        await tx.execute(
          sql`insert into storage.objects (bucket_id, name) values ('institution-assets', 'wipe-test/logo.png'),
              ('documents', 'applications/wipe-test-0/passport-0a1b2c3d4e5f.pdf'), ('uploads', 'parts/wipe-test.pdf'),
              ('transport', 'wipe-test/mulkiyah.pdf')`,
        );
        const listed = (
          await tx.execute<{ name: string }>(
            sql`select name from storage.objects where bucket_id in ('photos', 'documents', 'uploads', 'staff-files', 'teachers', 'transport')`,
          )
        ).map((r) => r.name);
        expect(await removeFiles(tx)).toBe(listed.length);
        expect(removed.every((c) => c.bucket !== "institution-assets" && c.names.length <= 1000)).toBe(true);
        expect(removed.flatMap((c) => c.names).sort()).toEqual(listed.sort());
        expect(listed).toEqual(
          expect.arrayContaining([
            ...fake,
            "applications/wipe-test-0/passport-0a1b2c3d4e5f.pdf",
            "parts/wipe-test.pdf",
            "wipe-test/mulkiyah.pdf",
          ]),
        );
        throw new Rollback();
      }),
    ).rejects.toThrow(Rollback);
  });
});
