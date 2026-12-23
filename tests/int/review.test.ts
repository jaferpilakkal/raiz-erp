import "./setup";
import { and, asc, eq, inArray } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { admissionNo as admissionNoInput, sameChild } from "@/lib/applications/admission-no";
import { computeChecks } from "@/lib/applications/checks";
import { listApplications, statusCounts, today } from "@/lib/db/applications";
import { db } from "@/lib/db/client";
import { dashboardData } from "@/lib/db/dashboard";
import { activityLog, getReview, numberOwner, searchSiblings, suggestAdmissionNo } from "@/lib/db/review";
import { application, changeLog, enrolment, feePlan, grade, institution, student } from "@/lib/db/schema";
import { applicationInput } from "@/lib/validators/application";
import { submitApplication } from "@/lib/workflows/applications";
import { pgError } from "@/lib/workflows/form";
import {
  confirmApplication,
  infoReceived,
  rejectApplication,
  requestInfo,
  saveApplicationSection,
  setSiblingVerdict,
} from "@/lib/workflows/review";
import { cleanBooks, pupil, testBooks, yearAt } from "./books";
import { areaId, fixtures, gradeId, YEAR, YEAR_RZG } from "./forms";
import { authUserFor } from "./users";
import { newFamily } from "./family";

// Seed (supabase/seed.sql): institutions, the current year, officers, and the fictional carried-over pupils.
const RLC = "22222222-2222-4222-8222-222222222222";
const JUNIOR = "55555555-5555-4555-8555-555555555555";
const OFFICER = "dddddddd-dddd-4ddd-8ddd-dddddddddddd"; // Raiz Learning Centre officer
const OMAR = "RZ-2023-044"; // active, Raiz Learning Centre, GRADE-9, born 2012
const AISHA = "RZ-2024-118"; // active, Raiz Learning Centre, born 2014
const LEO = "RZ-2022-015"; // withdrawn

const TAG = `m4test-${Date.now()}`;
const created: string[] = [];
const createdStudents: string[] = [];
const siblings = fixtures(TAG);
let grade3: string, grade9: string, baniyas: string;

async function submit(over: Record<string, unknown> = {}) {
  const r = applicationInput.safeParse({
    institutionId: RLC,
    programId: JUNIOR,
    gradeId: grade3,
    admissionType: "new",
    siblingClaimed: "no",
    studentName: `${TAG} Child ${created.length}`,
    dob: "2019-03-04",
    gender: "girl",
    nationalityState: "Indian, Kerala",
    email: "parent@example.com",
    mobile: "+971 50 000 0000",
    fatherName: "Fictional Father",
    areaId: baniyas,
    villaDetails: "Villa 1",
    transportOptIn: "no",
    ...over,
  });
  if (!r.success) throw new Error(JSON.stringify(r.error.issues));
  const s = await submitApplication(null, "public_form", r.data, null);
  if (!s.ok) throw new Error(s.error.message);
  created.push(s.id);
  return s.id;
}
const row = async (id: string) => (await db().select().from(application).where(eq(application.id, id)))[0];
async function confirm(id: string, admissionNo: string, over: Record<string, unknown> = {}) {
  const a = await row(id);
  return confirmApplication(
    OFFICER,
    id,
    {
      version: a.version,
      gradeId: a.gradeId,
      admissionType: a.admissionType,
      admissionNo,
      admissionDate: "2026-11-14",
      ...over,
    },
    "confirm",
  );
}
const code = (r: { ok: boolean; error?: { code: string } }) => (r.ok ? "ok" : r.error!.code);
/** Every enrolment has its own fee plan (M5): a fresh one, so a test's insert fails only on the rule it tests. */
const newPlan = async (gradeId: string) =>
  (
    await db()
      .insert(feePlan)
      .values({ institutionId: RLC, academicYearId: YEAR, gradeId, admissionType: "re_registration" })
      .returning()
  )[0].id;
const constraint = (name: string) => (e: unknown) => pgError(e).constraint === name;

beforeAll(async () => {
  const g = async (n: string) => (await db().select().from(grade).where(eq(grade.name, n)))[0].id;
  [grade3, grade9] = [await g("GRADE-3"), await g("GRADE-9")];
  baniyas = await areaId("Baniyas");
});
afterAll(async () => {
  await db().delete(application).where(inArray(application.id, created));
  if (createdStudents.length) await db().delete(student).where(inArray(student.id, createdStudents));
  await siblings.cleanup(); // after the forms that name them
});

describe("admission number: the one hard stop (roadmap M4)", () => {
  it("two open forms cannot hold the same number; the refusal carries a fresh suggestion", async () => {
    const [a, b] = [await submit(), await submit()];
    const no = (await suggestAdmissionNo(YEAR, RLC))!;
    expect(no).toMatch(/^RZ-2027-\d{3,}$/);
    expect(code(await confirm(a, no))).toBe("ok");
    const second = await confirm(b, no);
    expect(second).toMatchObject({ ok: false, error: { code: "number_taken" } });
    expect(!second.ok && second.error.suggestion).not.toBe(no);
    expect((await row(b)).admissionNo).toBeNull();
    // the partial unique index itself, without the workflow
    await expect(db().update(application).set({ admissionNo: no }).where(eq(application.id, b))).rejects.toThrow();
  });

  it("concurrent confirmations of one number: exactly one wins", async () => {
    const [c, d] = [await submit(), await submit()];
    const no = (await suggestAdmissionNo(YEAR, RLC))!;
    const results = await Promise.all([confirm(c, no), confirm(d, no)]);
    expect(results.map(code).sort()).toEqual(["number_taken", "ok"]);
  });

  it("a rejected form gives its number back (the index covers open forms only)", async () => {
    const [e, f] = [await submit(), await submit()];
    const no = (await suggestAdmissionNo(YEAR, RLC))!;
    expect(code(await confirm(e, no))).toBe("ok");
    expect(code(await rejectApplication(OFFICER, e, { reason: "Duplicate form" }))).toBe("ok");
    expect(code(await confirm(f, no))).toBe("ok");
  });

  it("a number already on a student is refused for a new admission, whatever its case or spacing", async () => {
    const g = await submit();
    expect(await confirm(g, OMAR)).toMatchObject({ ok: false, error: { code: "number_on_student" } });
    expect(code(await confirm(g, admissionNoInput.parse(` ${OMAR.toLowerCase()} `)))).toBe("number_on_student");
    // the database refuses a number that is not upper-cased and trimmed, so the indexes cannot be dodged
    await expect(
      db().update(application).set({ admissionNo: OMAR.toLowerCase() }).where(eq(application.id, g)),
    ).rejects.toThrow();
  });

  it("a re-registration keeps the student's own number, unless that student is already enrolled this year", async () => {
    const h = await submit({ admissionType: "re_registration", claimedAdmissionNo: OMAR, gradeId: grade9 });
    expect(code(await confirm(h, OMAR))).toBe("ok");

    const [aisha] = await db().select().from(student).where(eq(student.admissionNo, AISHA));
    const feePlanId = await newPlan(grade9);
    await db().insert(enrolment).values({
      studentId: aisha.id,
      academicYearId: YEAR,
      institutionId: RLC,
      programId: JUNIOR,
      gradeId: grade9,
      feePlanId,
    });
    try {
      const i = await submit({ admissionType: "re_registration", claimedAdmissionNo: AISHA });
      expect(await confirm(i, AISHA)).toMatchObject({ ok: false, error: { code: "already_enrolled" } });
      // a child who left this year comes back on the Students page, not on a second form (C3)
      await db()
        .update(enrolment)
        .set({ status: "withdrawn", statusReason: "Moved away", statusEffectiveDate: "2027-10-20" })
        .where(and(eq(enrolment.studentId, aisha.id), eq(enrolment.academicYearId, YEAR)));
      const message = async (id: string) => {
        const r = await confirm(id, AISHA);
        return r.ok ? "" : r.error.message;
      };
      expect(await message(i)).toMatch(/left this year\. .* on the Students page/);
      expect(await message(await submit())).toMatch(/needs a new number\. .* on the Students page/);
    } finally {
      await db()
        .delete(enrolment)
        .where(and(eq(enrolment.studentId, aisha.id), eq(enrolment.academicYearId, YEAR)));
      await db().delete(feePlan).where(eq(feePlan.id, feePlanId));
    }
  });

  it("next free skips every number held by a form or a student", async () => {
    const no = (await suggestAdmissionNo(YEAR, RLC))!;
    const n = Number(no.split("-")[2]);
    const [s] = await db()
      .insert(student)
      .values({
        familyId: await newFamily(),
        admissionNo: `RZ-2027-${String(n + 4).padStart(3, "0")}`,
        fullName: `${TAG} Student`,
        dob: "2018-01-01",
        gender: "boy",
      })
      .returning();
    createdStudents.push(s.id);
    expect(await suggestAdmissionNo(YEAR, RLC)).toBe(`RZ-2027-${String(n + 5).padStart(3, "0")}`);
  });

  it("each institution counts in its own format from its own starting number (ADR-019)", async () => {
    const RZG = "11111111-1111-4111-8111-111111111111";
    const rlcBefore = (await suggestAdmissionNo(YEAR, RLC))!;
    await db()
      .update(institution)
      .set({ admissionNoFormat: "RG/{YY}/{NNNN}", admissionNoStart: 50 })
      .where(eq(institution.id, RZG));
    try {
      expect(await suggestAdmissionNo(YEAR_RZG, RZG)).toBe("RG/27/0050");
      expect(await suggestAdmissionNo(YEAR, RLC)).toBe(rlcBefore); // Raiz Learning Centre's sequence is untouched
    } finally {
      await db()
        .update(institution)
        .set({ admissionNoFormat: "RZG-{YYYY}-{NNN}", admissionNoStart: 1 })
        .where(eq(institution.id, RZG));
    }
  });

  it("a grade the institution does not run is refused with a typed error", async () => {
    const j = await submit();
    const [kg1] = await db().select().from(grade).where(eq(grade.name, "KG-1"));
    expect(await confirm(j, (await suggestAdmissionNo(YEAR, RLC))!, { gradeId: kg1.id })).toMatchObject({
      ok: false,
      error: { code: "invalid", fields: { gradeId: expect.any(String) } },
    });
  });
});

describe("forms of two years (A8, audit §10.4 item 15)", () => {
  it("Submissions and its tabs hold the waiting forms of every year; the dashboard counts the current year's", async () => {
    const { id } = await testBooks("SUB", null);
    const day = (n: number) => new Date(Date.parse(today()) + n * 86_400_000).toISOString().slice(0, 10);
    const years = [
      await yearAt(id, { label: "2095-2096", startDate: day(-500), endDate: day(-101) }),
      await yearAt(id, { label: "2096-2097", startDate: day(-100), endDate: day(200) }),
      await yearAt(id, { label: "2097-2098", startDate: day(201), endDate: day(500), openOnForm: true }),
    ];
    await pupil(id, undefined, years[1]); // the year that contains today has a child, so the pages open on it
    const like = await row(await submit());
    const [own] = await db()
      .select({ gradeId: grade.id, programId: grade.programId })
      .from(grade)
      .where(eq(grade.id, await gradeId("GRADE-7", id)));
    const there = { ...own, areaId: await areaId("Baniyas", id) };
    const add = (year: number, over: Partial<typeof application.$inferInsert> = {}) =>
      db()
        .insert(application)
        .values({
          ...like,
          ...there,
          id: crypto.randomUUID(),
          reference: `${TAG}-${crypto.randomUUID()}`,
          institutionId: id,
          academicYearId: years[year],
          ...over,
        });
    try {
      for (const y of [0, 1, 2]) await add(y); // last year's, this year's and next year's, each waiting
      await add(0, { status: "rejected", rejectionReason: "Fictional" }); // last year's, done
      await add(1, { status: "rejected", rejectionReason: "Fictional" });
      const officer = authUserFor(OFFICER, "admission_officer", id);
      const listed = await listApplications(officer, {});
      const counts = await statusCounts(officer, {});
      expect(listed).toHaveLength(4);
      expect(counts).toMatchObject({ all: 4, submitted: 3, rejected: 1 });
      for (const status of ["submitted", "rejected"] as const)
        expect(await listApplications(officer, { status })).toHaveLength(counts[status]!);
      const d = await dashboardData(officer);
      expect(d!.years).toEqual(["2096-2097"]);
      expect(d!.counts).toMatchObject({ all: 2, submitted: 1, rejected: 1 });
    } finally {
      await cleanBooks([id]);
    }
  });
});

describe("every other check warns but allows Continue", () => {
  it("Emirates ID expiring before the AY ends, possible duplicate, no photo, unverified sibling: Continue saves", async () => {
    const name = `${TAG} Warned`;
    const over = {
      studentName: name,
      dob: "2016-06-06",
      emiratesId: "784-2016-1234567-1",
      emiratesIdValidTo: "2027-12-31", // valid today, expires before the AY ends (31 Mar 2028)
      siblingClaimed: "yes",
      siblingClaimText: "Elder brother, GRADE-9, Raiz LC",
    };
    const k = await submit(over);
    await submit({ ...over, siblingClaimed: "no" }); // same name + DOB
    expect(code(await confirm(k, (await suggestAdmissionNo(YEAR, RLC))!))).toBe("ok");
    const r = (await getReview(k))!;
    expect(r.status).toBe("submitted");
    expect(r.admissionDate).toBe("2026-11-14");
    expect(
      computeChecks(r)
        .filter((c) => !c.ok)
        .map((c) => c.key),
    ).toEqual(["emirates_id", "duplicate", "photo", "sibling"]);
  });
  it("the Emirates ID check follows the year's end, 31 March 2028 since M10 (it was 30 June)", async () => {
    const idCheck = async (validTo: string) => {
      const k = await submit({ emiratesId: "784-2019-7654321-2", emiratesIdValidTo: validTo });
      return computeChecks((await getReview(k))!).find((c) => c.key === "emirates_id")!.ok;
    };
    expect(await idCheck("2028-04-15")).toBe(true);
    expect(await idCheck("2028-03-31")).toBe(false);
  });
});

describe("lock-switch saves", () => {
  it("a correction is logged with old and new values, the actor and reason unlock; the version moves on", async () => {
    const l = await submit();
    const before = await row(l);
    const r = await saveApplicationSection(OFFICER, l, {
      version: before.version,
      fatherName: "Fictional Father",
      fatherProfession: "Engineer",
      fatherMobile: null,
      fatherWhatsapp: null,
      fatherEmail: null,
    });
    expect(code(r)).toBe("ok");
    expect((await row(l)).version).toBe(before.version + 1);
    const [log] = await db()
      .select()
      .from(changeLog)
      .where(and(eq(changeLog.rowId, l), eq(changeLog.action, "update")));
    expect(log).toMatchObject({ actorUserId: OFFICER, reason: "unlock" });
    expect(log.changedColumns).toEqual(expect.arrayContaining(["father_profession", "version"]));
    expect((log.old as Record<string, unknown>).father_profession).toBeNull();
    expect((log.new as Record<string, unknown>).father_profession).toBe("Engineer");
    const entries = await activityLog(l);
    expect(entries.at(-1)).toMatchObject({ actorName: "Demo Officer (Learning Centre)", reason: "unlock" });
    expect(entries.at(-1)!.changes).toContainEqual({ label: "Father's profession", from: "–", to: "Engineer" });
  });

  it("a stale form is refused and changes nothing", async () => {
    const m = await submit();
    const v = (await row(m)).version;
    expect(code(await saveApplicationSection(OFFICER, m, { version: v, motherName: "First" }))).toBe("ok");
    expect(code(await saveApplicationSection(OFFICER, m, { version: v, motherName: "Second" }))).toBe("stale");
    expect((await row(m)).motherName).toBe("First");
  });

  it("clearing both parents' names is refused with a typed error", async () => {
    const n = await submit();
    expect(
      await saveApplicationSection(OFFICER, n, { version: (await row(n)).version, fatherName: null }),
    ).toMatchObject({ ok: false, error: { code: "invalid", fields: { fatherName: expect.any(String) } } });
  });

  it("a decided form and an unknown id are refused with typed errors", async () => {
    const o = await submit();
    await rejectApplication(OFFICER, o, { reason: "Withdrawn by parent" });
    expect(code(await saveApplicationSection(OFFICER, o, { version: (await row(o)).version, motherName: "X" }))).toBe(
      "closed",
    );
    expect(code(await confirm(o, (await suggestAdmissionNo(YEAR, RLC))!))).toBe("closed");
    expect(code(await saveApplicationSection(OFFICER, crypto.randomUUID(), { version: 1, motherName: "X" }))).toBe(
      "not_found",
    );
  });
});

describe("status moves (UPDATE … WHERE status = expected)", () => {
  it("request info → needs info → info received → submitted; each only from its own state", async () => {
    const p = await submit();
    expect(code(await infoReceived(OFFICER, p))).toBe("status_changed");
    expect(code(await requestInfo(OFFICER, p, { note: "Send the Emirates ID copy" }))).toBe("ok");
    expect(await row(p)).toMatchObject({ status: "needs_info", needsInfoNote: "Send the Emirates ID copy" });
    expect(code(await requestInfo(OFFICER, p, { note: "Again" }))).toBe("status_changed");
    expect(code(await infoReceived(OFFICER, p))).toBe("ok");
    expect((await row(p)).status).toBe("submitted");
    const logs = await db()
      .select({ reason: changeLog.reason, actor: changeLog.actorUserId })
      .from(changeLog)
      .where(and(eq(changeLog.rowId, p), eq(changeLog.action, "update")))
      // the order things happened: without ORDER BY, rows come back in storage order, which large audit rows
      // (M6's letter snapshots) can shuffle
      .orderBy(asc(changeLog.id));
    expect(logs.map((l) => l.reason)).toEqual(["request_info", "info_received"]);
    expect(logs.every((l) => l.actor === OFFICER)).toBe(true);
  });

  it("two simultaneous rejections: one wins, the other is told the form moved", async () => {
    const q = await submit();
    const results = await Promise.all([
      rejectApplication(OFFICER, q, { reason: "One" }),
      rejectApplication(OFFICER, q, { reason: "Two" }),
    ]);
    expect(results.map(code).sort()).toEqual(["ok", "status_changed"]);
    const r = await row(q);
    expect(r).toMatchObject({ status: "rejected", reviewedBy: OFFICER });
    expect(r.decidedAt).not.toBeNull();
    expect(code(await requestInfo(OFFICER, q, { note: "x" }))).toBe("status_changed");
  });

  it("an unknown id is not_found, not a crash", async () => {
    expect(code(await requestInfo(OFFICER, crypto.randomUUID(), { note: "x" }))).toBe("not_found");
  });
});

describe("sibling search across all institutions, minimal fields (data-model §8)", () => {
  it("finds a pupil by name or admission number and returns exactly the five fields, the institution with its colour", async () => {
    const hits = await searchSiblings("omar rah");
    const omar = hits.find((h) => h.admissionNo === OMAR)!;
    const shown = ["active", "admissionNo", "fullName", "gradeName", "institutionName", "institutionTone"];
    expect(Object.keys(omar).sort()).toEqual(shown);
    expect(omar).toEqual({
      fullName: "Omar Rahman",
      admissionNo: OMAR,
      gradeName: "GRADE-9",
      institutionName: "Raiz Learning Centre",
      institutionTone: "purple",
      active: true,
    });
    expect(await searchSiblings(LEO.toLowerCase())).toEqual([expect.objectContaining({ active: false })]);
  });

  it("with a form's school year, Active means a place in that year, at either institution (DR-06)", async () => {
    const active = async (no: string) => (await searchSiblings(no, YEAR))[0]!.active;
    expect(await active(OMAR)).toBe(false); // a place last year only
    expect(await active(await siblings.elder())).toBe(true);
    expect(await active(await siblings.elder(YEAR_RZG))).toBe(true);
  });

  it("LIKE wildcards are literal and short queries return nothing", async () => {
    expect(await searchSiblings("%%")).toEqual([]);
    expect(await searchSiblings("__")).toEqual([]);
    expect(await searchSiblings("o")).toEqual([]);
  });

  it("verified needs a sibling with a place in the form's year, at any age; it records who and when", async () => {
    const s = await submit({ dob: "2019-01-01", siblingClaimed: "yes", siblingClaimText: "Omar, GRADE-9" });
    expect(code(await setSiblingVerdict(OFFICER, s, { verdict: "verified", siblingAdmissionNo: LEO }))).toBe(
      "sibling_inactive",
    );
    expect(code(await setSiblingVerdict(OFFICER, s, { verdict: "verified", siblingAdmissionNo: "RZ-1999-999" }))).toBe(
      "sibling_not_found",
    );
    expect(code(await setSiblingVerdict(OFFICER, s, { verdict: "verified", siblingAdmissionNo: OMAR }))).toBe(
      "sibling_inactive", // a place in another year only
    );
    const no = await siblings.elder();
    expect(code(await setSiblingVerdict(OFFICER, s, { verdict: "verified", siblingAdmissionNo: no }))).toBe("ok");
    const r = await row(s);
    expect(r).toMatchObject({ siblingVerdict: "verified", siblingVerifiedBy: OFFICER });
    expect(r.siblingVerifiedAt).not.toBeNull();
    expect((await getReview(s))!.sibling).toMatchObject({ admissionNo: no });

    // owner, 23 Nov 2026: enrolled earlier is enough, the officer judges it; no date-of-birth check
    const older = await submit({ dob: "2010-01-01" });
    expect(code(await setSiblingVerdict(OFFICER, older, { verdict: "verified", siblingAdmissionNo: no }))).toBe("ok");
  });

  it("verified by hand: a sibling not in the system needs no student chosen (owner, 23 Nov 2026)", async () => {
    const h = await submit({ siblingClaimed: "yes", siblingClaimText: "Sara, GRADE-4, joined before the ERP" });
    expect(code(await setSiblingVerdict(OFFICER, h, { verdict: "verified", siblingAdmissionNo: null }))).toBe("ok");
    expect(await row(h)).toMatchObject({
      siblingVerdict: "verified",
      siblingStudentId: null,
      siblingVerifiedBy: OFFICER,
    });
    expect((await getReview(h))!.sibling).toBeNull();
  });

  it("a child is never its own sibling, by its number or by its name and birth date (stage 1, PR 8; DR-50)", async () => {
    const verdict = (id: string, no: string) =>
      setSiblingVerdict(OFFICER, id, { verdict: "verified", siblingAdmissionNo: no });
    const aisha = await submit({ admissionType: "re_registration", studentName: "Aisha Rahman", dob: "2014-05-14" });
    expect(code(await verdict(aisha, AISHA))).toBe("sibling_is_self");
    const leo = await submit({ admissionType: "re_registration", claimedAdmissionNo: LEO });
    expect(code(await confirm(leo, LEO))).toBe("ok");
    expect(code(await verdict(leo, LEO))).toBe("sibling_is_self");
    // the other way round: the number of the sibling already chosen is not this child's
    const younger = await submit({ siblingClaimed: "yes", siblingClaimText: "Aisha, GRADE-7" });
    const no = await siblings.elder();
    expect(code(await verdict(younger, no))).toBe("ok");
    expect(await confirm(younger, no)).toMatchObject({
      ok: false,
      error: { code: "invalid", fields: { admissionNo: expect.stringContaining("brother or sister") } },
    });
  });

  it("not eligible needs no sibling", async () => {
    const t = await submit({ siblingClaimed: "yes", siblingClaimText: "Someone" });
    expect(code(await setSiblingVerdict(OFFICER, t, { verdict: "not_eligible", siblingAdmissionNo: null }))).toBe("ok");
    expect(await row(t)).toMatchObject({ siblingVerdict: "not_eligible", siblingStudentId: null });
  });
});

describe("M4 review fixes", () => {
  it("a re-registration carrying another pupil's number is confirmed with a warning, never linked silently", async () => {
    // Aisha's number on a younger child of the family (Omar's is held by an earlier test's open form)
    const u = await submit({ admissionType: "re_registration", claimedAdmissionNo: AISHA, dob: "2019-04-05" });
    expect(code(await confirm(u, AISHA))).toBe("ok"); // warns only (requirements §4.4)
    const owner = await numberOwner(AISHA);
    expect(owner).toEqual({ fullName: "Aisha Rahman", dob: "2014-05-14" });
    const r = (await getReview(u))!;
    expect(sameChild(owner!, { fullName: r.studentName, dob: r.dob })).toBe(false);
    expect(await numberOwner("RZ-1999-999")).toBeNull();
  });

  it("a sibling verdict on a decided form is refused", async () => {
    const v = await submit();
    await rejectApplication(OFFICER, v, { reason: "Applied twice" });
    expect(code(await setSiblingVerdict(OFFICER, v, { verdict: "not_eligible", siblingAdmissionNo: null }))).toBe(
      "closed",
    );
  });

  it("an unknown area on a section save is a typed error, not a 500", async () => {
    const w = await submit();
    expect(
      await saveApplicationSection(OFFICER, w, {
        version: (await row(w)).version,
        areaId: crypto.randomUUID(),
        villaDetails: "Villa 2",
      }),
    ).toMatchObject({ ok: false, error: { code: "invalid", fields: { areaId: expect.any(String) } } });
  });

  it("an inactive grade is refused on confirm", async () => {
    const x = await submit();
    const [g8] = await db().select().from(grade).where(eq(grade.name, "GRADE-8"));
    await db().update(grade).set({ isActive: false }).where(eq(grade.id, g8.id));
    try {
      expect(await confirm(x, (await suggestAdmissionNo(YEAR, RLC))!, { gradeId: g8.id })).toMatchObject({
        ok: false,
        error: { code: "invalid", fields: { gradeId: expect.any(String) } },
      });
    } finally {
      await db().update(grade).set({ isActive: true }).where(eq(grade.id, g8.id));
    }
  });

  it("a save that changes nothing visible leaves no empty activity entry", async () => {
    const y = await submit();
    const before = (await activityLog(y)).length;
    expect(code(await saveApplicationSection(OFFICER, y, { version: (await row(y)).version, motherName: null }))).toBe(
      "ok",
    );
    expect((await row(y)).version).toBe(2); // the save happened (and is in change_log) …
    expect(await activityLog(y)).toHaveLength(before); // … but shows nothing to read
  });
});

describe("new constraints (standards §3)", () => {
  const omarId = async () => (await db().select().from(student).where(eq(student.admissionNo, OMAR)))[0].id;
  it("a student has one enrolment per academic year", async () => {
    const [prev] = await db()
      .select()
      .from(enrolment)
      .where(eq(enrolment.studentId, await omarId()));
    const feePlanId = await newPlan(grade9);
    await expect(
      db()
        .insert(enrolment)
        .values({ ...prev, id: undefined, feePlanId }),
    ).rejects.toSatisfy(constraint("enrolment_student_year"));
    await db().delete(feePlan).where(eq(feePlan.id, feePlanId));
  });
  it("an enrolment can only name a grade its institution runs", async () => {
    const [rzg] = await db().select().from(institution).where(eq(institution.shortCode, "RZG"));
    const feePlanId = await newPlan(grade3);
    await expect(
      db()
        .insert(enrolment)
        .values({
          studentId: await omarId(),
          academicYearId: YEAR_RZG,
          institutionId: rzg.id,
          programId: JUNIOR,
          gradeId: grade3,
          feePlanId,
        }),
    ).rejects.toSatisfy(constraint("enrolment_grade_fk"));
    await db().delete(feePlan).where(eq(feePlan.id, feePlanId));
  });
  it("a student's admission number is stored upper-cased and trimmed, and unique", async () => {
    const base = {
      familyId: await newFamily(),
      fullName: `${TAG} Constraint`,
      dob: "2018-01-01",
      gender: "boy" as const,
    };
    await expect(
      db()
        .insert(student)
        .values({ ...base, admissionNo: "rz-2099-001" }),
    ).rejects.toThrow();
    await expect(
      db()
        .insert(student)
        .values({ ...base, admissionNo: " RZ-2099-001" }),
    ).rejects.toThrow();
    await expect(
      db()
        .insert(student)
        .values({ ...base, admissionNo: OMAR }),
    ).rejects.toThrow();
  });
});
