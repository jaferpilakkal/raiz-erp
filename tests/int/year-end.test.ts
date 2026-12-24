// Stage 5 tasks 7.2 to 7.4 (Y9, Y10): the night of a school year's last day, the homes held for the new year, what the
// institution admin and the office do for a child who waits, and coming back later.
import "./setup";
import { and, asc, eq, inArray, lt, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { authorize } from "@/lib/authz";
import { answerChecks } from "@/lib/db/applications";
import { db } from "@/lib/db/client";
import { canComeBack, comebacks, familyQuestions, reregYears } from "@/lib/db/reregistration";
import { collectionList, earlierYears } from "@/lib/db/collection";
import { familyYears } from "@/lib/db/family/children";
import { familyFees, familyOwed } from "@/lib/db/family/fees";
import { remindable } from "@/lib/db/family/reminders";
import { payYears } from "@/lib/db/online";
import { suggestAdmissionNo } from "@/lib/db/review";
import {
  academicYear,
  application,
  busPlace,
  certificateCounter,
  document,
  enrolment,
  family,
  familyRequest,
  grade,
  leaveRequest,
  reRegistration,
  student,
  transportRate,
  transportRequest,
  tuitionRate,
} from "@/lib/db/schema";
import { nextYearStudents } from "@/lib/db/transport/students";
import { yearEndScreen } from "@/lib/db/year-end";
import { openingYears, pickYears, yearsOf } from "@/lib/db/years";
import type { CertificateSnapshot } from "@/lib/documents/certificate";
import { leaveTotals, schoolYear } from "@/lib/hr/days";
import { reRegisterInput } from "@/lib/validators/reregistration";
import { recordInputs } from "@/lib/validators/students";
import { approveApplication } from "@/lib/workflows/approve";
import { notComing, reRegister } from "@/lib/workflows/reregistration";
import { confirmApplication } from "@/lib/workflows/review";
import { changeStatus, saveStudentSection } from "@/lib/workflows/students";
import { closeYears, decideLeaving, moveHomes } from "@/lib/workflows/year-end";
import { SUPER, yearAt } from "./books";
import { familyOf } from "./family";
import { areaId, code, fixtures, gradeId, OFFICER, RLC, row as formRow, RZG } from "./forms";
import { addBus, addRoute, clock } from "./riders";
import { authUserFor } from "./users";

// The night acts on every year that has ended, at every institution. So these tests have years of their own, all over
// before the first year of the seed or of any other test file: only they have ended on any day used here.
//   Y1: 2021-04-01 to 2022-03-31 at both.
//   Y2: from 2022-04-01; Raiz Learning Centre's ends 2023-03-31, Raiz Global's two months later.
//   Y3: from 2023-04-01 at Raiz Learning Centre and from 2023-06-01 at Raiz Global.
const TAG = `s5ye-${Date.now()}`;
const f = fixtures(TAG);
const admin = authUserFor(SUPER, "institution_admin", RLC);
const office = { userId: OFFICER, saidSo: "Mother, by phone" };

type Years = Record<"y1" | "y2" | "y3", string>;
const years: Record<string, Years> = {};
const labels = { y1: "2021-2022", y2: "2022-2023", y3: "2023-2024" };
const baniyas: Record<string, string> = {};
const mine = () => Object.values(years).flatMap((y) => Object.values(y));
let busId = "";
let routeId = "";

type Kid = { studentId: string; enrolmentId: string; familyId: string; at: string; email: string };
type Admit = { at?: string; grade?: string; house?: string; in?: keyof Years; date?: string } & Record<string, unknown>;

/** A child admitted into one of these years; the same `house` is one family. */
async function admit(who: string, o: Admit = {}): Promise<Kid> {
  const { at = RLC, grade: g = "GRADE-7", house = who, in: y = "y1", date = "2021-04-01", ...over } = o;
  const email = `${house}.${TAG}@example.com`.toLowerCase();
  const id = await f.submit({
    year: labels[y],
    institutionId: at,
    gradeId: await gradeId(g, at),
    studentName: `${who} ${TAG}`,
    email,
    fatherMobile: "+971 50 000 0101",
    ...over,
  });
  const a = await formRow(id);
  const confirmed = await confirmApplication(
    OFFICER,
    id,
    {
      version: a.version,
      gradeId: a.gradeId,
      admissionType: a.admissionType,
      admissionNo: (await suggestAdmissionNo(years[at]![y], at))!,
      admissionDate: date,
    },
    "confirm",
  );
  expect(code(confirmed)).toBe("ok");
  expect(code(await approveApplication(OFFICER, id))).toBe("ok");
  const [e] = await db().select().from(enrolment).where(eq(enrolment.applicationId, id));
  return { studentId: e!.studentId, enrolmentId: e!.id, familyId: await familyOf(e!.studentId), at, email };
}

type Answer = { day?: string; goes?: string; to?: string; villa?: string; transport?: "yes" | "no" };
const inputOf = (c: Kid, o: Answer = {}) =>
  reRegisterInput.parse({
    enrolmentId: c.enrolmentId,
    version: 0,
    email: c.email,
    fatherMobile: "+971 50 000 0101",
    areaId: baniyas[o.goes ?? c.at],
    villaDetails: o.villa ?? "Villa 1",
    transportOptIn: o.transport ?? "no",
    ...(o.to && { to: o.to }),
  });
const rowOf = async (c: Kid) =>
  (await db().select().from(reRegistration).where(eq(reRegistration.enrolmentId, c.enrolmentId)))[0]!;
/** The office's answer for next year; the id of the form it makes. */
async function answer(c: Kid, o: Answer = {}) {
  const r = await reRegister(office, inputOf(c, o), {}, o.day ?? "2021-05-01");
  expect(code(r)).toBe("ok");
  return (await rowOf(c)).applicationId!;
}
async function approve(formId: string) {
  expect(code(await approveApplication(OFFICER, formId))).toBe("ok");
  return (await db().select().from(enrolment).where(eq(enrolment.applicationId, formId)))[0]!;
}
/** As the opening asks. */
const ask = async (c: Kid) =>
  db().insert(reRegistration).values({
    studentId: c.studentId,
    enrolmentId: c.enrolmentId,
    institutionId: c.at,
    academicYearId: years[c.at]!.y2,
    askedAt: new Date(),
  });
async function withdraw(enrolmentId: string, effectiveDate: string, reason: string) {
  const [e] = await db().select().from(enrolment).where(eq(enrolment.id, enrolmentId));
  const r = await changeStatus(OFFICER, { id: e!.id, version: e!.version, status: "withdrawn", effectiveDate, reason });
  expect(code(r)).toBe("ok");
}

const placeOf = async (id: string) => (await db().select().from(enrolment).where(eq(enrolment.id, id)))[0]!;
const person = async (c: Kid) => (await db().select().from(student).where(eq(student.id, c.studentId)))[0]!;
const home = async (c: Kid) => (await db().select().from(family).where(eq(family.id, c.familyId)))[0]!;
const yearRow = async (id: string) => (await db().select().from(academicYear).where(eq(academicYear.id, id)))[0]!;
const certificates = (c: Kid) =>
  db()
    .select({ enrolmentId: document.enrolmentId, snapshot: document.snapshot })
    .from(document)
    .innerJoin(enrolment, eq(enrolment.id, document.enrolmentId))
    .where(and(eq(enrolment.studentId, c.studentId), eq(document.kind, "leaving_certificate")));
const reasonPrinted = async (c: Kid) =>
  ((await certificates(c))[0]!.snapshot as CertificateSnapshot).rows.find((r) => r.label === "Reason")!.value;

/** The night, after making sure that no year but these tests' own has ended by that day. */
async function night(day: string) {
  const due = await db().select({ id: academicYear.id }).from(academicYear).where(lt(academicYear.endDate, day));
  expect(due.filter((y) => !mine().includes(y.id))).toEqual([]);
  clock(day);
  await closeYears(day);
}

/** Everything a second run of the same night must leave alone. */
async function everything() {
  const places = await db().select().from(enrolment).where(inArray(enrolment.academicYearId, mine())).orderBy(asc(enrolment.id)); // prettier-ignore
  const ids = places.map((p) => p.studentId);
  return {
    places,
    students: await db().select().from(student).where(inArray(student.id, ids)).orderBy(asc(student.id)),
    documents: await db().select({ id: document.id }).from(document).where(inArray(document.enrolmentId, places.map((p) => p.id))).orderBy(asc(document.id)), // prettier-ignore
    counters: await db().select().from(certificateCounter).orderBy(asc(certificateCounter.institutionId)),
    closed: (await db().select().from(academicYear).where(inArray(academicYear.id, mine())).orderBy(asc(academicYear.id))).map((y) => y.closedAt), // prettier-ignore
  };
}

beforeAll(async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  clock("2021-05-01");
  for (const [at, y2End, y3Start, y3End] of [
    [RLC, "2023-03-31", "2023-04-01", "2024-03-31"],
    [RZG, "2023-05-31", "2023-06-01", "2024-05-31"],
  ] as const) {
    const year = (y: keyof Years, startDate: string, endDate: string) =>
      yearAt(at, { label: labels[y], startDate, endDate, openOnForm: true });
    years[at] = {
      y1: await year("y1", "2021-04-01", "2022-03-31"),
      y2: await year("y2", "2022-04-01", y2End),
      y3: await year("y3", y3Start, y3End),
    };
    baniyas[at] = await areaId("Baniyas", at);
    const grades = await db().select().from(grade).where(eq(grade.institutionId, at));
    for (const academicYearId of Object.values(years[at]!)) {
      const own = { institutionId: at, academicYearId };
      await db()
        .insert(tuitionRate)
        .values(
          grades.map((g) => ({ ...own, programId: g.programId, gradeId: g.id, annualNew: 1000, annualRereg: 900 })),
        );
      await db()
        .insert(transportRate)
        .values({ ...own, areaId: baniyas[at]!, monthlyFee: 330 });
    }
    for (const [y, opens, closes] of [
      ["y2", "2021-04-10", "2021-06-30"],
      ["y3", "2022-04-10", "2022-06-30"],
    ] as const)
      await db()
        .update(academicYear)
        .set({ reregOpens: opens, reregCloses: closes, reregOpenedAt: new Date() })
        .where(eq(academicYear.id, years[at]![y]));
  }
  busId = await addBus([RLC], { number: TAG });
  routeId = await addRoute(RLC, busId, [baniyas[RLC]!], { name: TAG });
}, 60_000);

afterAll(async () => {
  vi.useRealTimers();
  if (!mine().length) return;
  const own = sql.join(
    mine().map((id) => sql`${id}`),
    sql`, `,
  );
  const places = sql`(select id from enrolment where academic_year_id in (${own}))`;
  const forms = sql`(select id from application where academic_year_id in (${own}))`;
  const plans = sql`(select id from fee_plan where academic_year_id in (${own}))`;
  // most of these are never deleted by the app: with the triggers off
  await db().transaction(async (tx) => {
    await tx.execute(sql`set local session_replication_role = replica`);
    const pupils = await tx.execute<{ id: string }>(
      sql`select distinct student_id as id from enrolment where academic_year_id in (${own})`,
    );
    await tx.execute(sql`delete from email_send where enrolment_id in ${places} or application_id in ${forms}`);
    for (const t of [
      "document",
      "fee_change_note",
      "leave_request",
      "transport_request",
      "transport_note",
      "bus_place",
    ])
      await tx.execute(sql`delete from ${sql.identifier(t)} where enrolment_id in ${places}`);
    await tx.execute(sql`delete from unlock_event where record_id in ${places}`);
    if (pupils.length) {
      const ids = sql.join(
        pupils.map((p) => sql`${p.id}`),
        sql`, `,
      );
      for (const t of ["family_request", "re_registration"])
        await tx.execute(sql`delete from ${sql.identifier(t)} where student_id in (${ids})`);
      await tx.execute(sql`delete from student where id in (${ids})`);
    }
    for (const t of ["discount", "fee_plan_line"])
      await tx.execute(sql`delete from ${sql.identifier(t)} where fee_plan_id in ${plans}`);
    for (const t of ["enrolment", "application", "fee_plan", "number_counter", "tuition_rate", "transport_rate"])
      await tx.execute(sql`delete from ${sql.identifier(t)} where academic_year_id in (${own})`);
    await tx.execute(sql`delete from academic_year where id in (${own})`);
    if (routeId) {
      await tx.execute(sql`delete from bus_route_area where route_id = ${routeId}`);
      await tx.execute(sql`delete from bus_route where id = ${routeId}`);
    }
    if (busId) {
      await tx.execute(sql`delete from bus_institution where bus_id = ${busId}`);
      await tx.execute(sql`delete from bus where id = ${busId}`);
    }
  });
}, 60_000);

// This year's children. Each name says what becomes of them.
let moves: Kid, quits: Kid, nine: Kid, little: Kid, silent: Kid, never: Kid, sent: Kid, drop: Kid, gone: Kid;
let gave: Kid, rider: Kid, mover: Kid, brother: Kid, changed: Kid, first: Kid, second: Kid;
let sentForm: string, dropForm: string, riderForm: string;
/** What the family's Fees, a payment online and the reminder ask for the old year of this child. */
async function askedFor(c: Kid, day: string) {
  const row = (await familyFees({ familyId: c.familyId }, day)).tables
    .flatMap((t) => t.rows)
    .find((r) => r.enrolmentId === c.enrolmentId)!;
  const online = (await familyOwed(await payYears([c.enrolmentId], day), day)).get(c.enrolmentId)!;
  const mail = (await remindable(day)).find((r) => r.familyId === c.familyId)!;
  return {
    fees: [row.month, row.pending],
    online: [online.toMonth, online.pending],
    mail: mail.lines.find((l) => l.institutionId === c.at)!.amount,
  };
}
const busRows = () => db().select().from(busPlace).where(eq(busPlace.enrolmentId, rider.enrolmentId));

describe("the night of the last day (Y9)", () => {
  beforeAll(async () => {
    clock("2021-05-01");
    moves = await admit("Moves");
    quits = await admit("Quits");
    nine = await admit("Nine", { grade: "GRADE-9" });
    little = await admit("Little", { at: RZG, grade: "KG-2", dob: "2016-05-01" });
    silent = await admit("Silent");
    never = await admit("Never"); // re-registration never asked them
    sent = await admit("Sent");
    drop = await admit("Drop");
    gone = await admit("Gone");
    gave = await admit("Gave");
    rider = await admit("Rider", { transportOptIn: "yes", house: "Sent" }); // a brother of Sent's
    mover = await admit("Mover", { house: "Riders" });
    brother = await admit("Brother", { house: "Riders", dob: "2016-06-06" });
    changed = await admit("Changed");
    first = await admit("First", { house: "Twins" });
    second = await admit("Second", { house: "Twins", dob: "2016-07-07" });
    await db().insert(busPlace).values({
      enrolmentId: rider.enrolmentId,
      institutionId: RLC,
      academicYearId: years[RLC]!.y1,
      routeId,
      areaId: baniyas[RLC]!,
      pickupPoint: "Villa 1",
      position: 1,
      firstDay: "2021-05-01",
      addedBy: SUPER,
    });

    await approve(await answer(moves));
    expect(code(await notComing(office, { enrolmentId: quits.enrolmentId, reason: "Moving away" }, "2021-05-01"))).toBe("ok"); // prettier-ignore
    await approve(await answer(little, { goes: RLC }));
    await ask(silent);
    sentForm = await answer(sent);
    dropForm = await answer(drop);
    riderForm = await answer(rider, { transport: "yes" });
    // held homes (gap 7): one with a brother who rides, one the family changes, one whose place is given up, and twins
    await approve(await answer(mover, { villa: "Villa 22", transport: "yes" }));
    await approve(await answer(brother, { transport: "yes" }));
    await approve(await answer(changed, { villa: "Villa 22" }));
    await approve(await answer(first, { villa: "Villa 31" }));
    clock("2021-05-02"); // the one approved last is the family's newest word
    await approve(await answer(second, { villa: "Villa 32", day: "2021-05-02" }));
    const gaveNext = await approve(await answer(gave, { villa: "Villa 22" }));

    const s = await person(changed);
    const school = recordInputs.school.parse({
      version: s.version,
      familyId: s.familyId,
      familyVersion: (await home(changed)).version,
      previousSchool: "NIL",
      completedClass: "NIL",
      areaId: baniyas[RLC],
      villaDetails: "Villa 77",
    });
    expect(await saveStudentSection(OFFICER, changed.enrolmentId, "school", school)).toEqual({ ok: true });

    clock("2021-10-04");
    await withdraw(gaveNext.id, "2021-10-04", "Changing school next year"); // next year's place alone (gap 4)
    await withdraw(gone.enrolmentId, "2021-10-04", "Moved to another city");
    // the database's clock is the real one: the answers were given during their year
    await db()
      .update(reRegistration)
      .set({ answeredAt: new Date("2021-05-01T08:00:00Z") })
      .where(eq(reRegistration.studentId, sent.studentId));

    // what still waits when the year ends
    const asks = { institutionId: RLC, academicYearId: years[RLC]!.y1, askedBy: SUPER };
    await db().insert(familyRequest).values({ familyId: quits.familyId, studentId: quits.studentId, about: "health", ask: "New allergy", askedBy: SUPER }); // prettier-ignore
    await db().insert(leaveRequest).values({ ...asks, enrolmentId: silent.enrolmentId, fromDate: "2022-03-28", toDate: "2022-03-29", reason: "Family visit" }); // prettier-ignore
    await db()
      .insert(transportRequest)
      .values({ ...asks, enrolmentId: moves.enrolmentId, kind: "stop", months: 1 });
  }, 120_000);

  it("before it, the Year end page's table adds up to every child of the year", async () => {
    clock("2022-03-01");
    const s = await yearEndScreen(admin, {}, "2022-03-01");
    expect(s.year!.id).toBe(years[RLC]!.y1);
    const ids = (list: { enrolmentId: string }[]) => list.map((p) => p.enrolmentId);
    const { placed, notComing: not, finish, unanswered, sent: waits, rejected } = s.night;
    expect(placed.length + not.length + finish.length + unanswered.length + waits.length + rejected.length).toBe(s.all); // prettier-ignore
    expect(rejected).toEqual([]);
    expect(ids(placed)).toContain(moves.enrolmentId);
    expect(ids(not)).toEqual(expect.arrayContaining([quits.enrolmentId, gave.enrolmentId]));
    expect(ids(finish)).toContain(nine.enrolmentId);
    expect(ids(unanswered)).toContain(silent.enrolmentId);
    expect(ids(waits)).toEqual(expect.arrayContaining([sent.enrolmentId, drop.enrolmentId, rider.enrolmentId]));
    expect(s.waiting).toEqual([]);
  });

  it("no home moves before the first day of the year it is for", async () => {
    clock("2022-03-31");
    await moveHomes("2022-03-31");
    expect((await home(mover)).villaDetails).toBe("Villa 1");
    expect((await rowOf(mover)).heldAddress).toBe("Villa 22");
  });

  it("the parent is asked for the same of the old year on its last day and on the next", async () => {
    // Little goes to Raiz Learning Centre: what is owed to Raiz Global stands alone there
    const owed = 1000;
    const all = { fees: [owed, owed], online: [owed, owed], mail: owed };
    for (const day of ["2022-03-31", "2022-04-01"]) expect(await askedFor(little, day)).toEqual(all);
    expect((await askedFor(silent, "2022-04-01")).fees).toEqual([owed, owed]);
  });

  it("completes the year, and each of Y9's rows gets its own end", async () => {
    const bus = await busRows();
    // Approved with no class is completed like the others (gap 16)
    expect(await placeOf(moves.enrolmentId)).toMatchObject({ status: "approved", divisionId: null });
    await night("2022-04-01");

    const over = { status: "completed", statusEffectiveDate: "2022-03-31" };
    // placed for next year: no reason, Active, no certificate
    expect(await placeOf(moves.enrolmentId)).toMatchObject({ ...over, statusReason: null });
    expect((await person(moves)).status).toBe("active");
    expect(await certificates(moves)).toEqual([]);
    // KG 2 to Raiz Learning Centre is moving up
    expect(await placeOf(little.enrolmentId)).toMatchObject({ ...over, statusReason: null });
    expect((await person(little)).status).toBe("active");
    expect(await certificates(little)).toEqual([]);
    // not coming back, and finishing: Alumni from the last day, with the certificate
    for (const [c, reason] of [
      [quits, "Moving away"],
      [nine, "Finished Grade 9"],
      [gave, "Changing school next year"], // the next year's place alone was withdrawn
    ] as const) {
      expect(await placeOf(c.enrolmentId)).toMatchObject({ ...over, statusReason: reason });
      expect(await person(c)).toMatchObject({ status: "alumni", statusOn: "2022-03-31" });
      expect(await certificates(c)).toMatchObject([{ enrolmentId: c.enrolmentId }]);
      expect(await reasonPrinted(c)).toBe(reason);
    }
    // nobody answered, or the office has not approved: completed, still Active
    for (const c of [silent, sent, drop, rider]) {
      expect(await placeOf(c.enrolmentId)).toMatchObject({ ...over, statusReason: null });
      expect((await person(c)).status).toBe("active");
      expect(await certificates(c)).toEqual([]);
    }
    // withdrawn during the year stays so, with the one certificate of that day
    expect((await placeOf(gone.enrolmentId)).status).toBe("withdrawn");
    expect((await person(gone)).status).toBe("withdrawn");
    expect(await certificates(gone)).toHaveLength(1);
    // bus places are left as they were
    expect(await busRows()).toEqual(bus);
  });

  it("the old year's debt stays with the parent, each institution apart (DR-10, Y11)", async () => {
    // completed by the night: one who moved up, and one who waits, whose pages still show the old year
    expect(await askedFor(little, "2022-04-01")).toEqual({ fees: [1000, 1000], online: [1000, 1000], mail: 1000 });
    expect(await askedFor(silent, "2022-04-01")).toEqual({ fees: [1000, 1000], online: [1000, 1000], mail: 1000 });
    const { tables } = await familyFees({ familyId: little.familyId }, "2022-04-01");
    expect(tables).toHaveLength(2);
    expect(tables.find((t) => t.institutionId === RZG)).toMatchObject({
      over: true,
      rows: [{ enrolmentId: little.enrolmentId, yearLabel: "2021-2022", lastYear: true, pending: 1000 }],
    });
    expect(tables.find((t) => t.institutionId === RLC)).toMatchObject({
      over: false,
      rows: [{ yearLabel: null, lastYear: false }],
    });
  });

  it("Fee accounts opens on the new year from its first day, with the old one's debts on top (Y11)", async () => {
    const day = "2022-04-01";
    const { yearIds } = await pickYears(admin, "fee.read", {}, day);
    expect(yearIds).toEqual([years[RLC]!.y2]);
    const old = await collectionList(admin, { yearIds: [years[RLC]!.y1], payment: "pending" }, day);
    expect(old.rows.map((r) => r.id)).toEqual(
      expect.arrayContaining([moves, quits, nine, silent].map((c) => c.enrolmentId)),
    );
    expect(await earlierYears(admin, { yearIds }, day)).toEqual([
      {
        institutionId: RLC,
        institutionName: old.rows[0]!.institutionName,
        yearLabel: "2021-2022",
        students: old.rows.length,
        amount: old.rows.reduce((sum, r) => sum + r.pending, 0),
      },
    ]);
  });

  it("closes what still waited, with nobody as who answered", async () => {
    const closed = { outcome: "closed", answeredBy: null, answeredAt: expect.any(Date) };
    expect(await db().select().from(familyRequest).where(eq(familyRequest.studentId, quits.studentId))).toMatchObject([closed]); // prettier-ignore
    expect(await db().select().from(leaveRequest).where(eq(leaveRequest.enrolmentId, silent.enrolmentId))).toMatchObject([closed]); // prettier-ignore
    expect(await db().select().from(transportRequest).where(eq(transportRequest.enrolmentId, moves.enrolmentId))).toMatchObject([closed]); // prettier-ignore
  });

  it("a second run changes nothing", async () => {
    const before = await everything();
    await closeYears("2022-04-01");
    expect(await everything()).toEqual(before);
  });

  it("the held homes reach their families on the first day, once (gap 7)", async () => {
    await moveHomes("2022-04-01");
    expect((await home(mover)).villaDetails).toBe("Villa 22");
    expect((await rowOf(mover)).heldAddress).toBeNull();
    // changed since the answer was sent: the newer home stays
    expect((await home(changed)).villaDetails).toBe("Villa 77");
    // the place was given up: nothing moves
    expect((await home(gave)).villaDetails).toBe("Villa 1");
    // of two brothers' homes, the one approved last
    expect((await home(first)).villaDetails).toBe("Villa 32");
    expect((await rowOf(first)).heldAddress).toBeNull();
    // Transportation looks at the brother who rides; the answer that said the new home brought its own area
    const next = async (c: Kid) =>
      (await db().select().from(enrolment).where(and(eq(enrolment.studentId, c.studentId), eq(enrolment.academicYearId, years[RLC]!.y2))))[0]!; // prettier-ignore
    expect((await next(brother)).transportCheck).toBe("address");
    expect((await next(mover)).transportCheck).toBeNull();

    const homes = () => Promise.all([mover, changed, gave, first].map(home));
    const before = await homes();
    await moveHomes("2022-04-01");
    expect(await homes()).toEqual(before);
  });

  it("the new year is the current one, and staff leave counts from zero (decision 12)", async () => {
    // Raiz Global's has no child yet, so its pages open on the one after it (`openingYear`)
    expect((await openingYears([RLC], "2022-04-01")).map((y) => y.id)).toEqual([years[RLC]!.y2]);
    expect((await reregYears(RLC, "2022-04-01")).now!.id).toBe(years[RLC]!.y2);
    const lastWeek = { from: "2022-03-28", to: "2022-03-31", half: false, decision: "unpaid" as const };
    expect(leaveTotals([lastWeek], schoolYear("2022-04-01"), [])).toEqual({ off: 0, paid: 0, unpaid: 0, open: 0 });
  });
});

describe("a child who waits after the year's end (Y9, gap 15)", () => {
  const waiting = async (user = admin) =>
    (await yearEndScreen(user, {}, "2022-04-05")).waiting.map((p) => p.enrolmentId);
  const decide = (c: Kid) =>
    decideLeaving(SUPER, { enrolmentId: c.enrolmentId, reason: "Family left the country" }, "2022-04-05");

  beforeAll(() => clock("2022-04-05"));

  it("is listed for the institution admin, and not for the other institution's", async () => {
    const own = await waiting();
    expect(own).toEqual(
      expect.arrayContaining([silent.enrolmentId, sent.enrolmentId, drop.enrolmentId, rider.enrolmentId]),
    );
    for (const c of [moves, quits, nine, gone, gave]) expect(own).not.toContain(c.enrolmentId);
    const other = authUserFor(SUPER, "institution_admin", RZG);
    expect(await waiting(other)).not.toContain(silent.enrolmentId);
    // a crafted id falls back to their own institution
    expect((await yearEndScreen(other, { institutionId: RLC }, "2022-04-05")).institution!.id).toBe(RZG);
  });

  it("the parent still sees the old year, is told to call the school and cannot answer", async () => {
    const shown = await familyYears(silent.familyId, "2022-04-05");
    expect(shown.find((y) => y.enrolmentId === silent.enrolmentId)).toMatchObject({ waits: true, live: true });
    expect(await familyQuestions(silent.familyId, "2022-04-05")).toMatchObject([
      { enrolmentId: silent.enrolmentId, state: "call", open: false },
    ]);
    // also one whose parent was never asked (Codex on #373); a child who has a place or left has no question
    expect(await familyQuestions(never.familyId, "2022-04-05")).toMatchObject([
      { enrolmentId: never.enrolmentId, state: "call", open: false },
    ]);
    for (const c of [moves, quits]) expect(await familyQuestions(c.familyId, "2022-04-05")).toEqual([]);
    const parent = { userId: SUPER }; // no `saidSo`: the family's own login
    expect(code(await reRegister(parent, inputOf(silent), {}, "2022-04-05"))).toBe("closed");
    expect(code(await notComing(parent, { enrolmentId: silent.enrolmentId, reason: "Moving" }, "2022-04-05"))).toBe("closed"); // prettier-ignore
  });

  it("only the institution admin and the super admin decide", () => {
    const at = { institutionId: RLC };
    for (const role of ["super_admin", "institution_admin"] as const)
      expect(authorize(authUserFor(SUPER, role, RLC), "yearend.decide", at)).toEqual({ ok: true });
    for (const role of ["admission_officer", "academic_coordinator"] as const)
      expect(authorize(authUserFor(SUPER, role, RLC), "yearend.decide", at).ok).toBe(false);
    expect(authorize(authUserFor(SUPER, "institution_admin", RZG), "yearend.decide", at).ok).toBe(false);
  });

  it("Not coming back makes them Alumni from the last day, and rejects the answer that waited", async () => {
    expect(await decide(drop)).toEqual({ ok: true, certificate: drop.enrolmentId });
    expect(await person(drop)).toMatchObject({ status: "alumni", statusOn: "2022-03-31" });
    expect((await placeOf(drop.enrolmentId)).statusReason).toBe("Family left the country");
    expect(await reasonPrinted(drop)).toBe("Family left the country");
    expect(await formRow(dropForm)).toMatchObject({ status: "rejected" });
    expect((await rowOf(drop)).answer).toBe("not_coming_back");
    expect(await waiting()).not.toContain(drop.enrolmentId);

    expect(code(await decide(drop))).toBe("not_waiting");
    for (const c of [moves, quits]) expect(code(await decide(c))).toBe("not_waiting");
    expect(await certificates(drop)).toHaveLength(1);
  });

  it("the office still re-registers them for the parent (gap 6), but says Not coming back on Year end", async () => {
    expect(code(await notComing(office, { enrolmentId: silent.enrolmentId, reason: "Moving" }, "2022-04-05"))).toBe("year_ended"); // prettier-ignore
    const form = await answer(silent, { day: "2022-04-05" });
    // no fees before they decided (Y9): the form is of that day, and April is billed as a whole
    expect(await formRow(form)).toMatchObject({ academicYearId: years[RLC]!.y2, admissionDate: "2022-04-05" });
    expect(await approve(form)).toMatchObject({ status: "approved", academicYearId: years[RLC]!.y2 });
    expect((await person(silent)).status).toBe("active");
    expect(await certificates(silent)).toEqual([]);
    expect(await waiting()).not.toContain(silent.enrolmentId);
    expect(code(await decide(silent))).toBe("not_waiting");
  });

  it("a form sent before the night is approved after it, and nothing says the year moved", async () => {
    const [seen] = await db()
      .select({ moved: answerChecks.placeMoved })
      .from(application)
      .where(eq(application.id, sentForm));
    expect(seen!.moved).toBe(false);
    // and a brother's answer that waits too still says to approve that one first, not "Sibling to verify"
    await db().update(application).set({ siblingClaimed: true, siblingClaimText: "Rider" }).where(eq(application.id, sentForm)); // prettier-ignore
    const [claim] = await db()
      .select({ waits: answerChecks.siblingWaits })
      .from(application)
      .where(eq(application.id, sentForm));
    expect(claim!.waits).toBe(true);
    await db().update(application).set({ siblingClaimed: false, siblingClaimText: null }).where(eq(application.id, sentForm)); // prettier-ignore
    await approve(sentForm);
    expect((await person(sent)).status).toBe("active");
    expect(await waiting()).not.toContain(sent.enrolmentId);
  });

  it("approved after the night, the bus place still goes on by itself (gap 20)", async () => {
    const next = await approve(riderForm);
    const [was] = await busRows();
    expect(await db().select().from(busPlace).where(eq(busPlace.enrolmentId, next.id))).toMatchObject([
      { routeId: was!.routeId, position: was!.position },
    ]);
    const year = (await yearsOf([RLC])).find((y) => y.id === years[RLC]!.y2)!;
    const listed = (await nextYearStudents(year, "2022-04-05")).find((s) => s.id === next.id)!;
    expect(listed.why).toBeNull();
    expect(listed.place).toBeTruthy();
  });
});

let older: Kid, younger: Kid;

describe("homes and years where the two institutions' days differ", () => {
  beforeAll(async () => {
    clock("2022-05-01");
    const at = { house: "Apart", in: "y2" as const, date: "2022-05-01" };
    older = await admit("Older", at);
    younger = await admit("Younger", { ...at, at: RZG, grade: "KG-1", dob: "2017-05-01" });
    await approve(await answer(older, { villa: "Villa 41", day: "2022-05-01" }));
    clock("2022-05-02");
    await approve(await answer(younger, { villa: "Villa 42", day: "2022-05-02" }));
  }, 60_000);

  it("the night of one institution's last day leaves the other's year alone", async () => {
    await night("2023-04-01");
    expect((await yearRow(years[RLC]!.y2)).closedAt).not.toBeNull();
    expect((await placeOf(older.enrolmentId)).status).toBe("completed");
    expect((await yearRow(years[RZG]!.y2)).closedAt).toBeNull();
    expect((await placeOf(younger.enrolmentId)).status).toBe("approved");
  });

  it("only the home approved last is applied, on its own year's first day; the other never", async () => {
    await moveHomes("2023-04-01"); // the older one's year has begun, but theirs is not the newest word
    expect((await home(older)).villaDetails).toBe("Villa 1");
    clock("2023-06-01");
    await moveHomes("2023-06-01");
    expect((await home(older)).villaDetails).toBe("Villa 42");
    expect((await rowOf(older)).heldAddress).toBeNull();
    expect((await rowOf(younger)).heldAddress).toBeNull();
  });
});

describe("coming back later (Y10, task 7.4)", () => {
  const DAY = "2023-05-01"; // `quits` left on 2022-03-31
  const key = async (yearId: string) => `${await gradeId("GRADE-8")}.${yearId}`;

  beforeAll(() => clock(DAY));

  it("is offered for a year open to the form, to the office alone", async () => {
    const to = await key(years[RLC]!.y3);
    expect(await canComeBack(quits.enrolmentId, DAY)).toBe(true);
    expect((await comebacks(DAY)).map((g) => g.key)).toContain(to);
    // the parent's `to` is not read
    expect(code(await reRegister({ userId: SUPER }, inputOf(quits, { to }), {}, DAY))).toBe("not_asked");
    // a year that is over, and a grade that is none
    for (const bad of [await key(years[RLC]!.y1), `${crypto.randomUUID()}.${years[RLC]!.y3}`])
      expect(code(await reRegister(office, inputOf(quits, { to: bad }), {}, DAY))).toBe("not_asked");
  });

  it("approval keeps the number and the history, and makes the child Active", async () => {
    const was = await person(quits);
    const to = await key(years[RLC]!.y3);
    expect(code(await reRegister(office, inputOf(quits, { to }), {}, DAY))).toBe("ok");
    const form = (await rowOfYear(quits, years[RLC]!.y3)).applicationId!;
    expect(await formRow(form)).toMatchObject({ admissionNo: was.admissionNo, admissionDate: DAY });
    expect(await approve(form)).toMatchObject({
      studentId: quits.studentId,
      academicYearId: years[RLC]!.y3,
      gradeId: await gradeId("GRADE-8"),
      status: "approved",
    });
    expect(await person(quits)).toMatchObject({ status: "active", admissionNo: was.admissionNo });
    expect(await placeOf(quits.enrolmentId)).toMatchObject({ status: "completed", statusReason: "Moving away" });
    expect(await certificates(quits)).toHaveLength(1);
  });

  it("one who left in the current year comes back by Change status, not here", async () => {
    const [current] = await db().select().from(enrolment).where(and(eq(enrolment.studentId, older.studentId), eq(enrolment.academicYearId, years[RLC]!.y3))); // prettier-ignore
    await withdraw(current!.id, DAY, "Moved to another city");
    expect(await canComeBack(current!.id, DAY)).toBe(false);
    const to = await key(years[RLC]!.y3);
    const r = await reRegister(office, inputOf({ ...older, enrolmentId: current!.id }, { to }), {}, DAY);
    expect(code(r)).toBe("not_asked");
  });
});

/** The answer for one year; a child who comes back has a row for each year answered about. */
async function rowOfYear(c: Kid, yearId: string) {
  const [r] = await db()
    .select()
    .from(reRegistration)
    .where(and(eq(reRegistration.studentId, c.studentId), eq(reRegistration.academicYearId, yearId)));
  return r!;
}
