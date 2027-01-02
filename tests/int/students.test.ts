import "./setup";
import { csvRows, xlsxRows } from "../xlsx";
import { authUserFor, rolesFor } from "./users";
import type { Role } from "@/lib/authz";
import { and, asc, eq, gt, inArray, max, sql, getTableColumns } from "drizzle-orm";
import { afterAll, describe, expect, it, vi } from "vitest";
import { saveRecordAction } from "@/lib/actions/students";
import { unlockAction } from "@/lib/actions/unlock";
import type { SessionUser } from "@/lib/auth";
import { today } from "@/lib/db/applications";
import type { AuthUser } from "@/lib/authz";
import { db, type Tx } from "@/lib/db/client";
import { studentRecord, studentsList, type StudentFilters } from "@/lib/db/students";
import {
  application,
  changeLog,
  division,
  document,
  enrolment,
  family,
  exportLog,
  feePlanLine,
  guardian,
  reportCard,
  student,
  studentAbsence,
  studentRemark,
} from "@/lib/db/schema";
import { absencesOf } from "@/lib/db/teachers/absences";
import { reportCardsOf } from "@/lib/db/teachers/class-files";
import { studentRemarksOf } from "@/lib/db/teachers/student";
import { withActor } from "@/lib/db/with-actor";
import type { CardSnapshot } from "@/lib/documents/cards";
import type { LetterSnapshot } from "@/lib/documents/letter";
import { refreshDocuments } from "@/lib/documents/refresh";
import { approveApplication } from "@/lib/workflows/approve";
import { allocateDivision } from "@/lib/workflows/divisions";
import { saveFees, saveOfficerDiscount } from "@/lib/workflows/fees";
import { setSiblingVerdict } from "@/lib/workflows/review";
import { feesInput } from "@/lib/validators/fees";
import { applicationInput } from "@/lib/validators/application";
import { recordInputs, type RecordSave } from "@/lib/validators/students";
import { submitApplication } from "@/lib/workflows/applications";
import { confirmApplication } from "@/lib/workflows/review";
import { changeStatus, exportStudents, saveStudentSection } from "@/lib/workflows/students";
import {
  areaId,
  broken,
  code,
  fixtures,
  gradeId,
  JUNIOR,
  OFFICER,
  OLD_YEARS,
  OMAR,
  RLC,
  RZG,
  view,
  YEAR,
  YEARS,
  dropDivisions,
} from "./forms";
import { ADMIN as SUPER_ADMIN, cleanBooks, pupil, SUPER, testBooks, yearAt } from "./books";
import { addBus, addRoute, cleanSchools, clock, coordinator, nextYear, rider, school } from "./riders";
import { placeStudent } from "@/lib/workflows/transport/places";
import { familyOf, newFamily } from "./family";

const session = vi.hoisted(() => ({ user: null as unknown }));
vi.mock("@/lib/auth", () => ({ requireUser: async () => session.user }));
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));
const as = (id: string, role: Role) => {
  session.user = { ...authUserFor(id, role, RLC), fullName: "Fictional", email: "x@example.com" } as SessionUser;
};
const posted = (values: Record<string, string | number>) => {
  const form = new FormData();
  for (const [k, v] of Object.entries(values)) form.set(k, String(v));
  return form;
};

const TAG = `m9stu-${Date.now()}`;
const COORD = "cccccccc-cccc-4ccc-8ccc-cccccccccccc"; // Raiz Learning Centre coordinator
const f = fixtures(TAG);
const divisions: string[] = [];
const elsewhere: string[] = []; // the institution of the office's-parts test
const parted: string[] = []; // and the enrolments its rows are about
afterAll(async () => {
  if (parted.length)
    await db().transaction(async (tx) => {
      await tx.execute(sql`set local session_replication_role = replica`); // none of these is ever deleted
      for (const t of [studentAbsence, studentRemark, reportCard])
        await tx.delete(t).where(inArray(t.enrolmentId, parted));
      // the other institution's enrolment goes first: its student is the form's, which `f.cleanup` removes
      await tx.delete(enrolment).where(inArray(enrolment.institutionId, elsewhere));
    });
  if (elsewhere.length) await cleanBooks(elsewhere);
  await f.cleanup(); // enrolments and their documents first: they reference the divisions
  if (divisions.length) await dropDivisions(divisions);
});

const enrolmentRow = async (id: string) => (await db().select().from(enrolment).where(eq(enrolment.id, id)))[0];
/** The student's row with their family's email, as the page shows it. */
const studentRow = async (id: string) =>
  (
    await db()
      .select({ ...getTableColumns(student), email: family.loginEmail, familyVersion: family.version })
      .from(student)
      .innerJoin(family, eq(family.id, student.familyId))
      .where(eq(student.id, id))
  )[0];
const documents = (enrolmentId: string) =>
  db()
    .select()
    .from(document)
    .where(eq(document.enrolmentId, enrolmentId))
    .orderBy(asc(document.kind), asc(document.version));
const lastLogId = async () =>
  (
    await db()
      .select({ m: max(changeLog.id) })
      .from(changeLog)
  )[0].m ?? 0;

/** A form submitted, confirmed and approved: its enrolment is Approved, with letter v1. */
async function approvedEnrolment(over: Record<string, unknown> = {}) {
  const id = await f.submit(over);
  const no = await f.confirm(id);
  const r = await approveApplication(OFFICER, id);
  if (!r.ok) throw new Error(r.error.message);
  const [e] = await db().select().from(enrolment).where(eq(enrolment.applicationId, id));
  return { ...e, no };
}

/** Approved, then allocated to a fresh GRADE-7 division: Enrolled, with both cards. */
async function enrolledEnrolment() {
  const e = await approvedEnrolment();
  const [d] = await db()
    .insert(division)
    .values({
      institutionId: RLC,
      academicYearId: YEAR,
      programId: JUNIOR,
      gradeId: await gradeId("GRADE-7"),
      name: `${TAG}-${divisions.length}`,
      capacity: 25,
    })
    .returning();
  divisions.push(d.id);
  const r = await allocateDivision(COORD, { divisionId: d.id, enrolment: [e.id] });
  if (!r.ok) throw new Error(r.error.message);
  return { ...(await enrolmentRow(e.id)), no: e.no };
}

const DAY = "2027-02-01";
const withdraw = (e: { id: string; version: number }, reason = "Family moved abroad") =>
  changeStatus(OFFICER, { id: e.id, version: e.version, status: "withdrawn", effectiveDate: DAY, reason });

/** The constraint `write` breaks, or "" when it succeeds; never committed either way. */
const brokenInRollback = (write: (tx: Tx) => Promise<unknown>) =>
  broken(
    db().transaction(async (tx) => {
      await write(tx);
      throw new Error("rolled back");
    }),
  );

describe("enrolment status columns (M9)", () => {
  it("needs a reason for Withdrawn and an effective date for Withdrawn and Completed", async () => {
    const [{ id: omar }] = await db().select({ id: student.id }).from(student).where(eq(student.admissionNo, OMAR));
    const set = (s: Partial<typeof enrolment.$inferInsert>) => (tx: Tx) =>
      tx.update(enrolment).set(s).where(eq(enrolment.studentId, omar));
    const day = "2026-11-18";
    expect(await brokenInRollback(set({ status: "withdrawn", statusEffectiveDate: day }))).toBe(
      "enrolment_withdrawn_reason",
    );
    expect(await brokenInRollback(set({ status: "withdrawn", statusReason: "Moved abroad" }))).toBe(
      "enrolment_status_dated",
    );
    expect(await brokenInRollback(set({ status: "completed" }))).toBe("enrolment_status_dated");
    expect(await brokenInRollback(set({ status: "completed", statusEffectiveDate: day }))).toBe("");
    expect(
      await brokenInRollback(set({ status: "withdrawn", statusReason: "Moved abroad", statusEffectiveDate: day })),
    ).toBe("");
  });
});

describe("changeStatus (screen 12, data-model §4)", () => {
  it("Approved → Withdrawn: reason and date kept, the student follows, the letter stays the admission's (the owner, 30 Dec 2026)", async () => {
    const e = await approvedEnrolment({ transportOptIn: "yes" });
    const before = await documents(e.id);
    expect(before.map((d) => d.kind)).toEqual(["admission_letter"]);
    const log = await lastLogId();
    expect(await withdraw(e)).toEqual({ ok: true });
    expect(await enrolmentRow(e.id)).toMatchObject({
      status: "withdrawn",
      statusReason: "Family moved abroad",
      statusEffectiveDate: DAY,
      version: e.version + 1,
    });
    expect((await studentRow(e.studentId)).status).toBe("withdrawn");
    expect(await documents(e.id)).toEqual(before);
    const [entry] = await db()
      .select()
      .from(changeLog)
      .where(and(gt(changeLog.id, log), eq(changeLog.tableName, "enrolment")));
    expect(entry).toMatchObject({ actorUserId: OFFICER, reason: "change_status", rowId: e.id });

    // a printed detail corrected later makes a version that still says what was agreed at admission
    await withActor(OFFICER, "test", async (tx) => {
      await tx
        .update(student)
        .set({ fullName: `${TAG} Corrected` })
        .where(eq(student.id, e.studentId));
      await refreshDocuments(tx, e.id);
    });
    const [first, second, ...more] = (await documents(e.id)).map((d) => d.snapshot as LetterSnapshot);
    expect(more).toEqual([]);
    const conveyance = (x: LetterSnapshot) => x.sections.find((s) => s.title === "Conveyance information");
    expect(conveyance(first!)!.rows[0]!.value).toBe("YES");
    expect([second!.fees, conveyance(second!)]).toEqual([first!.fees, conveyance(first!)]);
  });

  it("Enrolled → Completed keeps the student Active (Alumni comes with promotion); Enrolled → Withdrawn", async () => {
    const a = await enrolledEnrolment();
    expect(
      await changeStatus(OFFICER, {
        id: a.id,
        version: a.version,
        status: "completed",
        effectiveDate: DAY,
        reason: null,
      }),
    ).toEqual({ ok: true });
    expect(await enrolmentRow(a.id)).toMatchObject({
      status: "completed",
      statusEffectiveDate: DAY,
      statusReason: null,
    });
    expect((await studentRow(a.studentId)).status).toBe("active");

    const b = await enrolledEnrolment();
    const cards = await documents(b.id);
    expect(await withdraw(b)).toEqual({ ok: true });
    expect((await enrolmentRow(b.id)).status).toBe("withdrawn");
    expect((await studentRow(b.studentId)).status).toBe("withdrawn");
    expect(await documents(b.id)).toEqual(cards); // the letter and the cards stay as they are
  });

  it("refuses a move the state machine does not allow, a stale version and an unknown id, writing nothing", async () => {
    const e = await approvedEnrolment();
    const done = { id: e.id, version: e.version, effectiveDate: DAY, reason: null };
    expect(await changeStatus(OFFICER, { ...done, status: "completed" })).toMatchObject({
      ok: false,
      error: { code: "not_allowed", message: "An Approved student cannot move to Completed." },
    });
    expect(code(await withdraw({ id: e.id, version: e.version + 1 }))).toBe("stale");
    expect(code(await withdraw({ id: "00000000-0000-4000-8000-000000000000", version: 1 }))).toBe("not_found");
    expect(await enrolmentRow(e.id)).toMatchObject({ status: "approved", version: e.version, statusReason: null });
    expect((await studentRow(e.studentId)).status).toBe("active");

    expect(await withdraw(e)).toEqual({ ok: true });
    const w = await enrolmentRow(e.id);
    expect(code(await withdraw(w, "Twice"))).toBe("not_allowed");
    expect((await enrolmentRow(e.id)).statusReason).toBe("Family moved abroad");
  });

  it("back in the same year: the same enrolment is Approved and waits for a division (C3)", async () => {
    const e = await enrolledEnrolment();
    const letters = async () => (await documents(e.id)).filter((d) => d.kind === "admission_letter");
    expect(await withdraw(e)).toEqual({ ok: true });
    const left = await enrolmentRow(e.id);
    const back = { id: e.id, version: left.version, status: "approved" as const, effectiveDate: "2027-04-05" };
    expect(await changeStatus(OFFICER, { ...back, reason: null })).toEqual({ ok: true });
    expect(await enrolmentRow(e.id)).toMatchObject({
      status: "approved",
      statusEffectiveDate: "2027-04-05",
      divisionId: null,
      allocatedBy: null,
      allocatedAt: null,
      feePlanId: e.feePlanId,
      applicationId: e.applicationId,
      version: left.version + 1,
    });
    expect(await studentRow(e.studentId)).toMatchObject({ status: "active", admissionNo: e.no });
    // away before the year began and back in April: every month is charged again, so the first letter is still right
    expect((await letters()).map((d) => [d.version, d.reason])).toEqual([[1, "approval"]]);
    expect(code(await changeStatus(OFFICER, { ...back, reason: null }))).toBe("stale"); // a double click

    const r = await allocateDivision(COORD, { divisionId: e.divisionId!, enrolment: [e.id] });
    expect(r.ok).toBe(true);
    expect((await enrolmentRow(e.id)).status).toBe("enrolled");
    const again = { ...back, version: (await enrolmentRow(e.id)).version, reason: null };
    expect(await changeStatus(OFFICER, again)).toMatchObject({
      ok: false,
      error: { code: "not_allowed", message: "An Enrolled student cannot move to Approved." },
    });
  });

  it("a withdrawn student is no longer an elder sibling for the 10%", async () => {
    const elder = await approvedEnrolment({ dob: "2012-01-01" });
    const child = await f.submit({ siblingClaimed: "yes" });
    await f.confirm(child);
    expect(await withdraw(elder)).toEqual({ ok: true });
    expect(code(await setSiblingVerdict(OFFICER, child, { verdict: "verified", siblingAdmissionNo: elder.no }))).toBe(
      "sibling_inactive",
    );
  });
});

describe("the parts of the student's page the office reads (T12)", () => {
  it("are the child's own, never the other institution's remarks, and stay after the child has left", async () => {
    const e = await enrolledEnrolment();
    const other = await enrolledEnrolment();
    const b = await testBooks("T12", null);
    elsewhere.push(b.id);
    // a year before this one: a child is never in two at once
    const before = await yearAt(b.id, { label: "Before", startDate: "2026-04-01", endDate: "2027-03-31" });
    const theirs = await pupil(b.id, "Other Example", before);
    parted.push(e.id, other.id, theirs);
    await withActor(SUPER, "test", async (tx) => {
      // the same child at the other institution
      const [made] = await tx.select().from(enrolment).where(eq(enrolment.id, theirs));
      await tx.update(enrolment).set({ studentId: e.studentId }).where(eq(enrolment.id, theirs));
      await tx.delete(student).where(eq(student.id, made.studentId));
      for (const [enrolmentId, text] of [
        [e.id, "Ours"],
        [other.id, "Another child's"],
        [theirs, "Theirs"],
      ]) {
        const [r] = await tx.select().from(enrolment).where(eq(enrolment.id, enrolmentId));
        const at = { enrolmentId, institutionId: r.institutionId, academicYearId: r.academicYearId };
        await tx.insert(studentRemark).values({ ...at, kind: "remark", text, addedBy: SUPER });
        await tx.insert(studentAbsence).values({ ...at, day: "2027-09-20", reason: text, recordedBy: SUPER });
        await tx.insert(reportCard).values({
          ...at,
          term: 1,
          path: `${r.institutionId}/${crypto.randomUUID()}.pdf`,
          fileName: `${text}.pdf`,
          uploadedBy: SUPER,
        });
      }
    });
    const read = async () => {
      const o = (await studentRecord(e.id, SUPER_ADMIN))!;
      const { studentId, institutionId } = o.enrolment;
      return {
        year: o.year,
        // as the page reads them: up to the day the child left
        absences: (await absencesOf(e.id, institutionId, o.enrolment.endedOn ?? "2028-03-31")).rows.map(
          (r) => r.reason,
        ),
        remarks: (await studentRemarksOf(studentId, institutionId)).map((r) => r.text),
        cards: (await reportCardsOf(e.id)).map((r) => r.fileName),
      };
    };
    const own = {
      year: { from: "2027-04-01", to: "2028-03-31" },
      absences: ["Ours"],
      remarks: ["Ours"],
      cards: ["Ours.pdf"],
    };
    // a day of approved leave that runs past the day the child then leaves
    const [mine] = await db().select().from(enrolment).where(eq(enrolment.id, e.id));
    await withActor(
      SUPER,
      "test",
      (tx) =>
      tx.insert(studentAbsence).values({ enrolmentId: e.id, institutionId: mine.institutionId, academicYearId: mine.academicYearId, day: "2027-10-04", reason: "After", recordedBy: SUPER }), // prettier-ignore
    );
    expect(await read()).toEqual({ ...own, absences: ["After", "Ours"] });
    const leaving = { id: e.id, version: e.version, status: "withdrawn", effectiveDate: "2027-09-30", reason: "Moved" } as const; // prettier-ignore
    expect(await changeStatus(OFFICER, leaving)).toEqual({ ok: true });
    expect(await read()).toEqual(own);

    // the child is at the other institution now: the first one's office still corrects its record (T13, Q18)
    as(OFFICER, "admission_officer");
    const row = await studentRow(e.studentId);
    const { version, familyId, familyVersion } = row;
    const father = posted({ version, familyId, familyVersion, fatherName: "Fictional Father Corrected" });
    expect(await saveRecordAction(e.id, "father", father)).toEqual({ ok: true });
  });
});

describe("the student record behind the switch (screen 12)", () => {
  const latest = async (enrolmentId: string, kind: "admission_letter" | "id_card" | "ot_card") =>
    (await documents(enrolmentId)).filter((d) => d.kind === kind).at(-1)!;
  const kinds = async (enrolmentId: string) =>
    Object.fromEntries(
      await Promise.all(
        (["admission_letter", "id_card", "ot_card"] as const).map(async (k) => [
          k,
          (await latest(enrolmentId, k)).version,
        ]),
      ),
    );
  // raw values as the form posts them, through the record's own schemas
  const studentSection = (s: Awaited<ReturnType<typeof studentRow>>, over: Record<string, unknown> = {}) =>
    recordInputs.student.parse({
      version: s.version,
      studentName: s.fullName,
      dob: s.dob,
      gender: s.gender,
      nationalityState: s.nationalityState,
      emiratesId: s.emiratesId ?? "",
      emiratesIdValidTo: s.emiratesIdValidTo ?? "",
      mobile: s.mobile,
      whatsapp: s.whatsapp ?? "",
      ...over,
    });
  const parent = <R extends "father" | "mother">(
    s: { version: number; familyId: string; familyVersion: number },
    relation: R,
    name: string,
  ) =>
    recordInputs[relation].parse({
      version: s.version,
      familyId: s.familyId,
      familyVersion: s.familyVersion,
      [`${relation}Name`]: name,
    }) as RecordSave[R];

  it("a name change gives the letter, the ID card and the OT card a new version, reason change", async () => {
    const e = await enrolledEnrolment();
    const s = await studentRow(e.studentId);
    const log = await lastLogId();
    expect(
      await saveStudentSection(COORD, e.id, "student", studentSection(s, { studentName: `${TAG} Renamed` })),
    ).toEqual({ ok: true });
    expect(await studentRow(e.studentId)).toMatchObject({ fullName: `${TAG} Renamed`, version: s.version + 1 });
    expect(await kinds(e.id)).toEqual({ admission_letter: 2, id_card: 2, ot_card: 2 });
    expect((await latest(e.id, "id_card")).reason).toBe("change");
    const [entry] = await db()
      .select()
      .from(changeLog)
      .where(and(gt(changeLog.id, log), eq(changeLog.tableName, "student")));
    expect(entry).toMatchObject({ actorUserId: COORD, reason: "unlock" });
  });

  it("a parent's name reaches the letter and both cards (the ID card through its QR); an unchanged save writes none", async () => {
    const e = await enrolledEnrolment();
    let s = await studentRow(e.studentId);
    expect(await saveStudentSection(OFFICER, e.id, "father", parent(s, "father", "Fictional Father Renamed"))).toEqual({
      ok: true,
    });
    expect(await kinds(e.id)).toEqual({ admission_letter: 2, id_card: 2, ot_card: 2 });
    s = await studentRow(e.studentId);
    expect(await saveStudentSection(OFFICER, e.id, "student", studentSection(s))).toEqual({ ok: true });
    expect(await kinds(e.id)).toEqual({ admission_letter: 2, id_card: 2, ot_card: 2 });
  });

  it("a parent's mobile is in both cards' QR: a changed mobile gives each card a new version (the owner, 8 Dec 2026)", async () => {
    const e = await enrolledEnrolment();
    const s = await studentRow(e.studentId);
    const before = await kinds(e.id);
    const father = recordInputs.father.parse({
      version: s.version,
      familyId: s.familyId,
      familyVersion: s.familyVersion,
      fatherName: "Fictional Father",
      fatherMobile: "+971 50 111 2222",
    });
    expect(await saveStudentSection(OFFICER, e.id, "father", father)).toEqual({ ok: true });
    const after = await kinds(e.id);
    expect([after.id_card, after.ot_card]).toEqual([before.id_card + 1, before.ot_card + 1]);
    for (const kind of ["id_card", "ot_card"] as const) {
      const card = await latest(e.id, kind);
      expect(card.reason).toBe("change");
      expect((card.snapshot as CardSnapshot).qr).toContain(
        "Father: Fictional Father\nFather's mobile: +971 50 111 2222\nMother: Fictional Mother",
      );
    }
  });

  it("an area change reaches the letter and the OT card; the pickup point is the enrolment's, with transport only", async () => {
    const e = await enrolledEnrolment();
    const s = await studentRow(e.studentId);
    const school = recordInputs.school.parse({
      version: s.version,
      familyId: s.familyId,
      familyVersion: s.familyVersion,
      previousSchool: "Fictional Primary",
      completedClass: "GRADE-6",
      areaId: await areaId("Al Wathba"),
      villaDetails: "Villa 9",
      pickupPoint: "Gate 2",
    });
    expect(await saveStudentSection(OFFICER, e.id, "school", school)).toEqual({ ok: true });
    expect(await studentRow(e.studentId)).toMatchObject({ previousSchool: "Fictional Primary" });
    // the area is the year's (DR-07); no pick-up point, this family did not opt into transport
    expect(await enrolmentRow(e.id)).toMatchObject({ areaId: school.areaId, pickupPoint: null });
    expect(await kinds(e.id)).toEqual({ admission_letter: 2, id_card: 1, ot_card: 2 });
  });

  it("an unknown area is a field error; a parent's details without a name are refused, not dropped", async () => {
    const e = await enrolledEnrolment();
    const s = await studentRow(e.studentId);
    const school = recordInputs.school.parse({
      version: s.version,
      familyId: s.familyId,
      familyVersion: s.familyVersion,
      previousSchool: "NIL",
      completedClass: "NIL",
      areaId: await areaId("Baniyas", RZG), // the same name, the other institution's (ADR-048)
      villaDetails: "Villa 1",
    });
    expect(await saveStudentSection(OFFICER, e.id, "school", school)).toMatchObject({
      ok: false,
      error: { code: "invalid", fields: { areaId: "Choose an area from the list." } },
    });
    const { version, familyId, familyVersion } = s;
    const father = recordInputs.father.parse({
      version,
      familyId,
      familyVersion,
      fatherName: "",
      fatherMobile: "+971 50 111 1111",
    });
    expect(await saveStudentSection(OFFICER, e.id, "father", father)).toMatchObject({
      ok: false,
      error: { code: "invalid", fields: { fatherName: "Enter the father's name, or clear every field to remove him" } },
    });
    expect(await studentRow(e.studentId)).toEqual(s);
  });

  it("refuses a brother's page opened before the family changed; one that leaves the family as it is still saves", async () => {
    const e = await enrolledEnrolment();
    const mine = await studentRow(e.studentId);
    const brother = await f.submit({ email: mine.email! });
    await f.confirm(brother);
    expect((await approveApplication(OFFICER, brother)).ok).toBe(true);
    const [b] = await db().select().from(enrolment).where(eq(enrolment.applicationId, brother));
    const [opened, his] = [await studentRow(e.studentId), await studentRow(b!.studentId)]; // both pages open
    expect(his.familyId).toBe(opened.familyId);
    expect(await saveStudentSection(OFFICER, b!.id, "father", parent(his, "father", "Father Corrected"))).toEqual({
      ok: true,
    });
    const now = async () => ({
      student: await studentRow(e.studentId),
      parents: await db().select().from(guardian).where(eq(guardian.familyId, opened.familyId)).orderBy(guardian.relation), // prettier-ignore
    });
    const before = await now();
    expect(before.student.version).toBe(opened.version); // a parent's save is not the child's
    expect(code(await saveStudentSection(OFFICER, e.id, "father", parent(opened, "father", "Older words")))).toBe(
      "stale",
    );
    // the Student section keeps no email of the family's any more: it is changed on the family's record
    expect(() => studentSection(opened, { email: `${TAG}-older@example.com` })).toThrow();
    expect(await now()).toEqual(before);

    const own = studentSection(opened, { studentName: `${TAG} Own words` });
    expect(await saveStudentSection(OFFICER, e.id, "student", own)).toEqual({ ok: true });
    const reloaded = await studentRow(e.studentId);
    expect(await saveStudentSection(OFFICER, e.id, "father", parent(reloaded, "father", "Newer words"))).toEqual({
      ok: true,
    });
  });

  it("refuses a page opened before the child changed family, though both families are at one version", async () => {
    const e = await enrolledEnrolment();
    const opened = await studentRow(e.studentId);
    const other = await newFamily({ version: opened.familyVersion });
    await db().insert(guardian).values({ familyId: other, relation: "father", fullName: "Fictional Stranger" });
    // as Add a child and an approval move a child
    await db().update(student).set({ familyId: other }).where(eq(student.id, e.studentId));
    const theirs = () => db().select().from(guardian).where(eq(guardian.familyId, other));
    const before = await theirs();
    for (const section of ["father", "mother"] as const)
      expect(code(await saveStudentSection(OFFICER, e.id, section, parent(opened, section, "Older words")))).toBe(
        "stale",
      );
    expect(await theirs()).toEqual(before);
    const reloaded = await studentRow(e.studentId);
    expect(await saveStudentSection(OFFICER, e.id, "father", parent(reloaded, "father", "Their Father"))).toEqual({
      ok: true,
    });
  });

  it("refuses a stale version and removing the only parent, writing nothing; the other parent may go", async () => {
    const e = await enrolledEnrolment();
    const s = await studentRow(e.studentId);
    expect(
      code(await saveStudentSection(OFFICER, e.id, "student", studentSection({ ...s, version: s.version + 1 }))),
    ).toBe("stale");
    expect(
      code(
        await saveStudentSection(OFFICER, "00000000-0000-4000-8000-000000000000", "father", parent(s, "father", "X")),
      ),
    ).toBe("not_found");
    expect(await saveStudentSection(OFFICER, e.id, "mother", parent(s, "mother", ""))).toEqual({ ok: true });
    const familyId = await familyOf(e.studentId);
    const fathers = () => db().select().from(guardian).where(eq(guardian.familyId, familyId));
    expect((await fathers()).map((g) => g.relation)).toEqual(["father"]);
    const t = await studentRow(e.studentId);
    expect(await saveStudentSection(OFFICER, e.id, "father", parent(t, "father", ""))).toMatchObject({
      ok: false,
      error: { code: "invalid", fields: { fatherName: "Enter the father or mother's name" } },
    });
    expect((await fathers()).map((g) => g.relation)).toEqual(["father"]);
    expect((await studentRow(e.studentId)).version).toBe(t.version);
  });
});

describe("Health behind its own switch (T12, stage 2 task 5.1)", () => {
  const letters = async (enrolmentId: string) =>
    (await documents(enrolmentId)).filter((d) => d.kind === "admission_letter");
  const four = {
    healthConditions: "Asthma",
    healthAllergies: "Peanuts",
    healthMedication: "Inhaler",
    healthNotes: "Call her mother first",
  };

  it("the officer saves all four and the letter gets a new version that prints them", async () => {
    const e = await approvedEnrolment();
    const s = await studentRow(e.studentId);
    as(OFFICER, "admission_officer");
    expect(await unlockAction("enrolment", "health", e.id)).toEqual({ ok: true });
    expect(await saveRecordAction(e.id, "health", posted({ version: s.version, ...four }))).toEqual({ ok: true });
    expect(await studentRow(e.studentId)).toMatchObject({ ...four, version: s.version + 1 });
    const all = await letters(e.id);
    expect(all.map((d) => d.version)).toEqual([1, 2]);
    const printed = (all[1].snapshot as LetterSnapshot).sections
      .flatMap((x) => x.rows)
      .find((r) => r.label === "Medical information");
    expect(printed?.value).toBe("ASTHMA; ALLERGIES: PEANUTS; MEDICATION: INHALER; NOTES: CALL HER MOTHER FIRST");
  });

  it("a coordinator is refused on save and on unlock, and still saves the other sections", async () => {
    const e = await approvedEnrolment();
    const s = await studentRow(e.studentId);
    as(COORD, "academic_coordinator");
    expect(await unlockAction("enrolment", "health", e.id)).toMatchObject({ ok: false, error: { code: "not_found" } });
    expect(await saveRecordAction(e.id, "health", posted({ version: s.version, ...four }))).toMatchObject({
      ok: false,
      error: { code: "not_found" },
    });
    const school = {
      version: s.version,
      familyId: s.familyId,
      familyVersion: s.familyVersion,
      previousSchool: "Fictional Primary",
      completedClass: "GRADE-6",
      areaId: await areaId("Baniyas"),
      villaDetails: "Villa 9",
    };
    // no health field can ride in with another section
    for (const extra of ["medicalInfo", "healthNotes"])
      expect(await saveRecordAction(e.id, "school", posted({ ...school, [extra]: "x" }))).toMatchObject({
        ok: false,
        error: { code: "invalid" },
      });
    expect(await studentRow(e.studentId)).toEqual(s);
    expect(await saveRecordAction(e.id, "school", posted(school))).toEqual({ ok: true });
  });

  it("nobody changes it once the child has left Raiz", async () => {
    const e = await approvedEnrolment();
    const { version } = await enrolmentRow(e.id);
    expect(
      await changeStatus(OFFICER, {
        id: e.id,
        version,
        status: "withdrawn",
        effectiveDate: "2027-05-01",
        reason: "Fictional move",
      }),
    ).toEqual({ ok: true, certificate: e.id });
    const s = await studentRow(e.studentId);
    for (const [id, role] of [
      [OFFICER, "admission_officer"],
      ["aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", "super_admin"],
    ] as const) {
      as(id, role);
      const refused = { ok: false, error: { code: "not_allowed", message: expect.stringContaining("has left Raiz") } };
      expect(await unlockAction("enrolment", "health", e.id)).toMatchObject(refused);
      expect(await saveRecordAction(e.id, "health", posted({ version: s.version, ...four }))).toMatchObject(refused);
    }
    expect(await studentRow(e.studentId)).toEqual(s);
  });
});

describe("screen 12 list and export (studentsList)", () => {
  const user = (role: Role, ...institutionIds: string[]): AuthUser => ({
    id: role === "super_admin" ? "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa" : OFFICER,
    ...rolesFor(role, institutionIds),
    isActive: true,
    institutionIds,
  });
  const ADMIN = user("super_admin");

  it("lists a year's enrolments in the user's institutions, by name, with each filter and the search", async () => {
    const prev = await studentsList(ADMIN, { yearIds: OLD_YEARS });
    expect(prev.map((r) => [r.admissionNo, r.studentName, r.enrolmentStatus, r.studentStatus])).toEqual([
      ["RZ-2024-118", "Aisha Rahman", "enrolled", "active"],
      ["RZ-2022-015", "Leo Fernandes", "withdrawn", "withdrawn"],
      [OMAR, "Omar Rahman", "enrolled", "active"],
      ["RZ-2025-067", "Riya Menon", "enrolled", "active"],
    ]);
    expect(
      (await studentsList(user("admission_officer", RLC), { yearIds: OLD_YEARS })).map((r) => r.studentName),
    ).toEqual(["Aisha Rahman", "Leo Fernandes", "Omar Rahman"]);
    expect(
      (await studentsList(user("academic_coordinator", RZG), { yearIds: OLD_YEARS })).map((r) => r.studentName),
    ).toEqual(["Riya Menon"]);
    expect(await studentsList(user("admission_officer"), { yearIds: OLD_YEARS })).toEqual([]);
    const names = async (f: Omit<StudentFilters, "yearIds">) =>
      (await studentsList(ADMIN, { yearIds: OLD_YEARS, ...f })).map((r) => r.studentName);
    expect(await names({ institutionId: RZG })).toEqual(["Riya Menon"]);
    expect(await names({ status: "withdrawn" })).toEqual(["Leo Fernandes"]);
    expect(await names({ gradeId: await gradeId("GRADE-9") })).toEqual(["Omar Rahman"]);
    expect(await names({ q: "rahman" })).toEqual(["Aisha Rahman", "Omar Rahman"]);
    expect(await names({ q: "rz-2025" })).toEqual(["Riya Menon"]);

    const e = await enrolledEnrolment();
    const [row] = await studentsList(ADMIN, { yearIds: YEARS, divisionId: e.divisionId! });
    expect(row).toMatchObject({ id: e.id, admissionNo: e.no, divisionName: `${TAG}-${divisions.length - 1}` });
    expect(row.gradeName).toBe("GRADE-7");
  });

  it("the fee is the plan's year total, as on the Fees tab; the hint names a discount and a changed line", async () => {
    const plain = await f.submit();
    const changed = await f.submit({ transportOptIn: "yes" });
    for (const id of [plain, changed]) await f.confirm(id);
    expect(
      code(await saveOfficerDiscount(OFFICER, changed, { version: 0, name: "Staff child", percent: 5, flat: 0 })),
    ).toBe("ok");
    const v = await view(changed);
    const shown = Object.fromEntries(v.lines.map((l) => [l.key, String(l.amount)]));
    const typed = { ...shown, [v.lines.find((l) => l.kind === "fee_type")!.key]: "0" };
    expect(
      code(
        await saveFees(OFFICER, changed, feesInput.parse({ version: String(v.plan!.version), amount: typed, shown })),
      ),
    ).toBe("ok");
    const totals = {
      plain: (await view(plain)).result!.totals.year,
      changed: (await view(changed)).result!.totals.year,
    };
    for (const id of [plain, changed]) expect(code(await approveApplication(OFFICER, id))).toBe("ok");
    const rows = await studentsList(ADMIN, { yearIds: YEARS, q: TAG });
    const byForm = async (id: string) => {
      const [e] = await db().select().from(enrolment).where(eq(enrolment.applicationId, id));
      return rows.find((r) => r.id === e.id)!;
    };
    expect(await byForm(plain)).toMatchObject({ fee: totals.plain, feeHint: null });
    expect(await byForm(changed)).toMatchObject({ fee: totals.changed, feeHint: "discount · differs from standard" });
    expect(totals.changed).not.toBe(totals.plain);

    // An added line stays for the audit trail even once removed. It no longer changes the bill.
    const original = await byForm(plain);
    const [e] = await db().select().from(enrolment).where(eq(enrolment.id, original.id));
    const hint = async () =>
      (await studentsList(ADMIN, { yearIds: YEARS, q: TAG })).find((r) => r.id === original.id)?.feeHint;
    const [extra] = await withActor(OFFICER, "test", (tx) =>
      tx
        .insert(feePlanLine)
        .values({
          feePlanId: e.feePlanId,
          kind: "adhoc",
          label: "Science trip",
          amount: 120,
          chargeBasis: "one_time",
          term: 1,
          sortOrder: 80,
        })
        .returning(),
    );
    expect(await hint()).toBe("differs from standard");
    await withActor(OFFICER, "test", (tx) =>
      tx.update(feePlanLine).set({ isRemoved: true }).where(eq(feePlanLine.id, extra.id)),
    );
    expect(await hint()).toBeNull();
  });

  it("the export holds the same rows and is recorded in export_log", async () => {
    const mine = () => db().select().from(exportLog).where(eq(exportLog.what, "students_csv"));
    const seen = new Set((await mine()).map((r) => r.id));
    const f = { yearIds: OLD_YEARS, institutionId: RLC };
    const csv = (await exportStudents(ADMIN, f)).toString();
    const lines = csv.trim().split("\r\n");
    expect(lines[0]).toBe("Adm. no.,Student,Institution,Grade · division,Type,Fee,Enrolment,Student status");
    expect(lines.slice(1).map((l) => l.split(",")[1])).toEqual(["Aisha Rahman", "Leo Fernandes", "Omar Rahman"]);
    const fresh = (await mine()).filter((r) => !seen.has(r.id));
    expect(fresh.length).toBe(1);
    expect(fresh[0]).toMatchObject({ what: "students_csv", rowCount: 3, actorUserId: ADMIN.id });

    // ADR-041: the same rows as an Excel file and as a PDF, each recorded with its format
    expect(xlsxRows(await exportStudents(ADMIN, f, "xlsx"))).toEqual(csvRows(csv));
    expect((await exportStudents(ADMIN, f, "pdf")).subarray(0, 5).toString()).toBe("%PDF-");
    const all = (await mine()).filter((r) => !seen.has(r.id));
    expect(all.map((r) => [(r.filters as { format: string }).format, r.rowCount]).sort()).toEqual([
      ["csv", 3],
      ["pdf", 3],
      ["xlsx", 3],
    ]);
  });
});

// Design §9.1 (1 Jan 2027): who reads no fees somewhere is not sent them there. Roles are per institution.
describe("the fee figures of screen 12 go only to who reads fees in the student's institution", () => {
  const COORDINATOR = authUserFor(COORD, "academic_coordinator", RLC);
  /** Coordinator of Raiz Global, officer of Raiz Learning Centre. */
  const BOTH: AuthUser = {
    ...authUserFor(OFFICER, "admission_officer", RLC, RZG),
    grants: [
      { institutionId: RLC, role: "admission_officer" },
      { institutionId: RZG, role: "academic_coordinator" },
    ],
  };
  const all = { yearIds: OLD_YEARS };

  it("the list: no figure and no hint for a coordinator; both where the same person is an officer", async () => {
    const own = await studentsList(COORDINATOR, all);
    expect(own.length).toBeGreaterThan(0);
    expect(own.every((r) => !("fee" in r) && !("feeHint" in r))).toBe(true);

    const rows = await studentsList(BOTH, all);
    const at = (id: string) => rows.filter((r) => r.institutionId === id);
    expect(at(RZG).length).toBeGreaterThan(0);
    expect(at(RZG).every((r) => !("fee" in r) && !("feeHint" in r))).toBe(true);
    expect(at(RLC).length).toBeGreaterThan(0);
    expect(at(RLC)).toEqual(await studentsList(SUPER_ADMIN, { ...all, institutionId: RLC }));
    expect(at(RLC).every((r) => "fee" in r && "feeHint" in r)).toBe(true);
  });

  it("the file: no Fee column for a coordinator, and an empty cell where only the other institution's are read", async () => {
    const id = await f.submit();
    await f.confirm(id);
    expect(code(await approveApplication(OFFICER, id))).toBe("ok");
    const fee = String((await view(id)).result!.totals.year);
    const named = { yearIds: YEARS, q: TAG };
    const plain = ["Adm. no.", "Student", "Institution", "Grade · division", "Type", "Enrolment", "Student status"];
    const table = async (who: AuthUser, by: StudentFilters) => csvRows((await exportStudents(who, by)).toString());

    const own = await table(COORDINATOR, named);
    expect(own[0]).toEqual(plain);
    expect(own.length).toBeGreaterThan(1);
    expect(own.every((r) => r.length === plain.length)).toBe(true);
    expect(own.flat()).not.toContain(fee);
    expect(xlsxRows(await exportStudents(COORDINATOR, named, "xlsx"))[0]).toEqual(plain);

    const [head, ...rows] = await table(BOTH, { yearIds: [...YEARS, ...OLD_YEARS] });
    expect(head![5]).toBe("Fee");
    const fees = (name: string) => rows.filter((r) => r[2] === name).map((r) => r[5]);
    expect(fees("Raiz Learning Centre")).toContain(fee);
    expect(fees("Raiz Global").length).toBeGreaterThan(0);
    expect(fees("Raiz Global").every((x) => !x)).toBe(true);
    // narrowed to where they read none, the column goes too
    expect((await table(BOTH, { ...all, institutionId: RZG }))[0]).toEqual(plain);
  });
});

describe("carry-over (slice 8, requirements §6 Q5): manual entry with the issued number and a backdated date", () => {
  it("approval writes the system's own letter v1, printing the backdated admission date", async () => {
    const input = applicationInput.parse({
      institutionId: RLC,
      programId: JUNIOR,
      gradeId: await gradeId("GRADE-7"),
      year: "2027-2028",
      admissionType: "new",
      siblingClaimed: "no",
      studentName: `${TAG} Carried Over`,
      dob: "2015-03-04",
      gender: "boy",
      nationalityState: "Indian, Kerala",
      email: "parent@example.com",
      mobile: "+971 50 000 0000",
      fatherName: "Fictional Father",
      areaId: await areaId("Baniyas"),
      villaDetails: "Villa 1",
      transportOptIn: "no",
    });
    const s = await submitApplication(OFFICER, "manual", input, null);
    if (!s.ok) throw new Error(s.error.message);
    f.forms.push(s.id);
    const issued = `CO-${TAG.slice(-6).toUpperCase()}`; // a number issued from the sheet, in a legacy format
    const [form] = await db().select().from(application).where(eq(application.id, s.id));
    expect(form.source).toBe("manual");
    const confirmed = await confirmApplication(
      OFFICER,
      s.id,
      {
        version: form.version,
        gradeId: form.gradeId,
        admissionType: "new",
        admissionNo: issued,
        admissionDate: "2026-09-15",
      },
      "confirm",
    );
    expect(confirmed).toEqual({ ok: true });
    expect(code(await approveApplication(OFFICER, s.id))).toBe("ok");
    const [e] = await db().select().from(enrolment).where(eq(enrolment.applicationId, s.id));
    expect(e.admissionDate).toBe("2026-09-15");
    expect((await studentRow(e.studentId)).admissionNo).toBe(issued);
    const docs = await documents(e.id);
    expect(docs.map((d) => [d.kind, d.version, d.reason])).toEqual([["admission_letter", 1, "approval"]]);
    const rows = (docs[0].snapshot as LetterSnapshot).sections.flatMap((x) => x.rows);
    expect(rows.find((r) => r.label === "Date of admission")?.value).toBe("15-09-2026");
    expect(rows.find((r) => r.label === "Admission number")?.value).toBe(issued);
  });
});

// Stage 3 task 4.7 (gap 7, gap 17): with the bus, the area and the pick-up point are Transportation's.
describe("a child with the bus on the student's page", () => {
  const ids: string[] = [];
  afterAll(async () => {
    vi.useRealTimers();
    await cleanSchools(ids);
  }, 60_000);

  const made = async (name: string) => {
    const s = await school(name);
    ids.push(s.id);
    return s;
  };
  const studentOf = async (enrolmentId: string) => studentRow((await enrolmentRow(enrolmentId)).studentId);
  /** The school section as the page posts it for a child with the bus: no area, no pick-up point. */
  const posts = async (enrolmentId: string, villaDetails: string) => ({
    version: (await studentOf(enrolmentId)).version,
    familyId: (await studentOf(enrolmentId)).familyId,
    familyVersion: (await studentOf(enrolmentId)).familyVersion,
    previousSchool: "NIL",
    completedClass: "NIL",
    villaDetails,
  });
  const save = async (enrolmentId: string, villa: string) =>
    saveStudentSection(OFFICER, enrolmentId, "school", recordInputs.school.parse(await posts(enrolmentId, villa)));
  const mark = async (id: string) => (await enrolmentRow(id)).transportCheck;

  it("reads the Bus line of today: the bus and the route, Not assigned, or nothing without the bus (R0, T12)", async () => {
    const at = await made("BUS");
    const id = await rider(at.id, at.areas.Baniyas!);
    const line = async () => (await studentRecord(id, SUPER_ADMIN))!.bus;
    expect(await line()).toBe("Not assigned");
    const busId = await addBus([at.id], { number: "Bus 1" });
    const routeId = await addRoute(at.id, busId, [at.areas.Baniyas!], { name: "Baniyas" });
    expect(code(await placeStudent(coordinator(at.id), { enrolmentId: id, routeId }))).toBe("ok");
    expect(await line()).toBe("Bus 1, Baniyas route");
    // a withdrawal dated ahead keeps the line until the day, the day included (gap 20)
    const { status } = await enrolmentRow(id);
    const set = (values: Partial<typeof enrolment.$inferInsert>) =>
      withActor(SUPER, "test", (tx) => tx.update(enrolment).set(values).where(eq(enrolment.id, id)));
    const leaves = (day: string) =>
      set({ status: "withdrawn", statusReason: "Moved abroad", statusEffectiveDate: day });
    await leaves(today());
    expect(await line()).toBe("Bus 1, Baniyas route");
    await leaves(new Date(Date.parse(today()) - 864e5).toISOString().slice(0, 10));
    expect(await line()).toBeNull();
    await set({ status });
    await withActor(SUPER, "test", (tx) =>
      tx.update(enrolment).set({ transportOptIn: false }).where(eq(enrolment.id, id)),
    );
    expect(await line()).toBeNull();
  });

  it("refuses a posted area or pick-up point, by the workflow and by the action, and keeps both otherwise", async () => {
    const at = await made("REC");
    const id = await rider(at.id, at.areas.Baniyas!, { pickupPoint: "Old gate" });
    const before = await enrolmentRow(id);
    for (const extra of [{ areaId: at.areas["Al Wathba"]! }, { areaId: before.areaId! }, { pickupPoint: "New gate" }]) {
      const input = recordInputs.school.parse({ ...(await posts(id, "Villa 2")), ...extra });
      expect(await saveStudentSection(OFFICER, id, "school", input)).toMatchObject({
        ok: false,
        error: { code: "invalid", fields: { [Object.keys(extra)[0]!]: expect.stringContaining("Transportation") } },
      });
    }
    session.user = { ...authUserFor(OFFICER, "admission_officer", at.id), fullName: "Fictional", email: "x@example.com" }; // prettier-ignore
    const crafted = { ...(await posts(id, "Villa 2")), areaId: at.areas["Al Wathba"]! };
    expect(await saveRecordAction(id, "school", posted(crafted))).toMatchObject({ ok: false, error: { code: "invalid" } }); // prettier-ignore
    expect(await enrolmentRow(id)).toEqual(before);
    expect(await saveRecordAction(id, "school", posted(await posts(id, "Villa 2")))).toEqual({ ok: true });
    expect(await enrolmentRow(id)).toMatchObject({ areaId: before.areaId, pickupPoint: "Old gate" });
  });

  it("after a stop the area is the office's again, and the point is kept", async () => {
    const at = await made("STP");
    const id = await rider(at.id, at.areas.Baniyas!, { pickupPoint: "Old gate" });
    await withActor(SUPER, "test", async (tx) =>
      tx.update(enrolment).set({ transportUntil: "2027-11-30" }).where(eq(enrolment.id, id)),
    );
    const moved = async () => ({ ...(await posts(id, "Villa 9")), areaId: at.areas["Al Wathba"]! });
    const saves = async () => saveStudentSection(OFFICER, id, "school", recordInputs.school.parse(await moved()));
    clock("2027-11-30"); // the last day: still on the bus
    expect(await saves()).toMatchObject({ ok: false, error: { code: "invalid" } });
    clock("2028-01-10");
    expect(await saves()).toEqual({ ok: true });
    expect(await enrolmentRow(id)).toMatchObject({ areaId: at.areas["Al Wathba"]!, pickupPoint: "Old gate" });
    vi.useRealTimers();
  });

  it("a changed address marks each year the child rides that is not over, at either institution", async () => {
    const [a, b] = [await made("MKA"), await made("MKB")];
    const now = await rider(a.id, a.areas.Baniyas!);
    const later = await nextYear(now, a, { areaId: a.areas.Baniyas! });
    const moved = await rider(a.id, a.areas.Baniyas!);
    const elsewhere = await nextYear(moved, b, { areaId: b.areas.Baniyas! });
    const walks = await nextYear(await rider(a.id, a.areas.Baniyas!), a, {
      areaId: a.areas.Baniyas!,
      transport: false,
    });

    await withActor(SUPER, "test", async (tx) =>
      tx
        .update(family)
        .set({ villaDetails: "Villa 1" })
        .where(eq(family.id, await familyOf((await enrolmentRow(now)).studentId))),
    );
    clock("2027-10-10");
    expect(await save(now, "Villa 1")).toEqual({ ok: true });
    expect([await mark(now), await mark(later)]).toEqual([null, null]); // the same address
    expect(await save(now, "Villa 40")).toEqual({ ok: true });
    expect(await enrolmentRow(now)).toMatchObject({ transportCheck: "address", transportCheckOn: "2027-10-10" });
    expect(await mark(later)).toBe("address");
    expect(await save(moved, "Villa 41")).toEqual({ ok: true });
    expect([await mark(moved), await mark(elsewhere)]).toEqual(["address", "address"]);
    // the year without the bus posts its area, as the page does
    const own = recordInputs.school.parse({ ...(await posts(walks, "Villa 42")), areaId: a.areas.Baniyas! });
    expect(await saveStudentSection(OFFICER, walks, "school", own)).toEqual({ ok: true });
    expect(await mark(walks)).toBeNull(); // that year has no transport; the one that had it is marked
  });

  it("not a year that is over, one the child stopped riding in, or one they have left", async () => {
    const at = await made("MKC");
    const past = await rider(at.id, at.areas.Baniyas!);
    const coming = await nextYear(past, at, { areaId: at.areas.Baniyas! });
    const stopped = await rider(at.id, at.areas.Baniyas!);
    const left = await rider(at.id, at.areas.Baniyas!);
    await withActor(SUPER, "test", async (tx) => {
      await tx.update(enrolment).set({ transportUntil: "2027-09-30" }).where(eq(enrolment.id, stopped));
      await tx
        .update(enrolment)
        .set({ status: "withdrawn", statusReason: "Left", statusEffectiveDate: "2027-05-01" })
        .where(eq(enrolment.id, left));
    });
    clock("2027-10-10");
    // after a stop the page shows the area again, and posts it (gap 17)
    const again = { ...(await posts(stopped, "Villa 43")), areaId: at.areas.Baniyas! };
    expect(await saveStudentSection(OFFICER, stopped, "school", recordInputs.school.parse(again))).toEqual({
      ok: true,
    });
    expect(await save(left, "Villa 44")).toEqual({ ok: true });
    expect([await mark(stopped), await mark(left)]).toEqual([null, null]);
    clock("2028-05-01"); // the first year is over
    expect(await save(past, "Villa 45")).toEqual({ ok: true });
    expect([await mark(past), await mark(coming)]).toEqual([null, "address"]);
  });
});
