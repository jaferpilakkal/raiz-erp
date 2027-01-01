import "./setup";
import { rolesFor } from "./users";
import type { AuthUser, Role } from "@/lib/authz";
import { eq, inArray, sql } from "drizzle-orm";
import sharp from "sharp";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { SessionUser } from "@/lib/auth";
import { db } from "@/lib/db/client";
import { division, document, enrolment, family, feeChangeNote, student, transportRequest } from "@/lib/db/schema";
import { studentFees } from "@/lib/db/collection";
import { studentRecord } from "@/lib/db/students";
import { withActor } from "@/lib/db/with-actor";
import { allocateDivision } from "@/lib/workflows/divisions";
import { approveApplication } from "@/lib/workflows/approve";
import { changeStatus } from "@/lib/workflows/students";
import { placeStudent } from "@/lib/workflows/transport/places";
import { ADMIN, SUPER } from "./books";
import { dropDivisions, fixtures, gradeId, JUNIOR, OFFICER, RLC, RZG, waiterFor, YEAR } from "./forms";
import { familyOf } from "./family";
import {
  addBus,
  addRoute,
  ALL_MONTHS,
  cleanSchools,
  coordinator,
  nextYear,
  payOn,
  placeRows,
  rider,
  school,
  type School,
  untouched,
} from "./riders";

// The real server actions, with only the session and Next's cache stubbed: what a crafted request would reach.
const session = vi.hoisted(() => ({ user: null as unknown }));
vi.mock("@/lib/auth", () => ({ requireUser: async () => session.user }));
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));
// Storage in memory: CI's check job has no Storage key; the real private bucket is exercised by e2e.
const { storage } = vi.hoisted(() => ({ storage: new Map<string, Buffer>() }));
vi.mock("@/lib/auth/supabase", async (real) => ({
  ...(await real<typeof import("@/lib/auth/supabase")>()),
  supabaseAdmin: () => ({
    storage: {
      from: (bucket: string) => ({
        upload: async (path: string, body: Buffer) => (storage.set(`${bucket}/${path}`, body), { error: null }),
      }),
    },
  }),
}));
const actions = await import("@/lib/actions/students");

const TAG = `m9act-${Date.now()}`;
const as = (role: Role, ...institutionIds: string[]): SessionUser => ({
  id: role === "super_admin" ? "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa" : OFFICER,
  ...rolesFor(role, institutionIds),
  isActive: true,
  institutionIds,
  fullName: "Test",
  email: null,
  employmentId: null,
});
const fd = (o: Record<string, string>) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(o)) f.set(k, v);
  return f;
};

const f = fixtures(TAG);
const divisions: string[] = [];
afterAll(async () => {
  await f.cleanup(); // enrolments first: they reference the divisions
  await dropDivisions(divisions);
});
const COORD = "cccccccc-cccc-4ccc-8ccc-cccccccccccc"; // Raiz Learning Centre coordinator
const studentRow = async (id: string) => (await db().select().from(student).where(eq(student.id, id)))[0];
const photoForm = async () => {
  const png = await sharp({ create: { width: 40, height: 50, channels: 3, background: "#4a7" } })
    .png()
    .toBuffer();
  const form = new FormData();
  form.set("photo", new File([new Uint8Array(png)], "child.png", { type: "image/png" }));
  return form;
};
const enrolmentRow = async (id: string) => (await db().select().from(enrolment).where(eq(enrolment.id, id)))[0];
async function approved(over: Record<string, unknown> = {}) {
  const id = await f.submit(over);
  await f.confirm(id);
  const r = await approveApplication(OFFICER, id);
  if (!r.ok) throw new Error(r.error.message);
  return (await db().select().from(enrolment).where(eq(enrolment.applicationId, id)))[0];
}

describe("changeStatusAction: validate → authorize → changeStatus", () => {
  it("refuses a coordinator and another centre's officer as if the student did not exist; the admin may", async () => {
    const e = await approved();
    const form = () =>
      fd({ id: e.id, version: String(e.version), status: "withdrawn", effectiveDate: "2027-02-01", reason: "Moved" });
    for (const user of [as("academic_coordinator", RLC), as("admission_officer", RZG)]) {
      session.user = user;
      expect(await actions.changeStatusAction(undefined, form())).toMatchObject({
        ok: false,
        error: { code: "not_found" },
      });
    }
    expect((await enrolmentRow(e.id)).status).toBe("approved");
    session.user = as("super_admin");
    expect(await actions.changeStatusAction(undefined, form())).toEqual({ ok: true, message: "Status updated." });
    const left = await enrolmentRow(e.id);
    expect(left.status).toBe("withdrawn");

    // back in the same year (C3): the same rule on who may, and the day of return is asked
    const back = (effectiveDate: string) =>
      fd({ id: e.id, version: String(left.version), status: "approved", effectiveDate });
    session.user = as("admission_officer", RZG);
    expect(await actions.changeStatusAction(undefined, back("2027-05-10"))).toMatchObject({
      ok: false,
      error: { code: "not_found" },
    });
    session.user = as("admission_officer", RLC);
    expect(await actions.changeStatusAction(undefined, back(""))).toMatchObject({
      ok: false,
      error: { code: "invalid", fields: { effectiveDate: "Enter a valid date" } },
    });
    expect((await enrolmentRow(e.id)).status).toBe("withdrawn");
    expect(await actions.changeStatusAction(undefined, back("2027-05-10"))).toEqual({
      ok: true,
      message: "Status updated.",
    });
    expect((await enrolmentRow(e.id)).status).toBe("approved");
  });

  it("needs a reason for Withdrawn and a date; never offers Enrolled; a malformed id is not found", async () => {
    const e = await approved();
    session.user = as("admission_officer", RLC);
    const base = { id: e.id, version: String(e.version), status: "withdrawn", effectiveDate: "2027-02-01" };
    expect(await actions.changeStatusAction(undefined, fd({ ...base, reason: "  " }))).toMatchObject({
      ok: false,
      error: { code: "invalid", fields: { reason: "Write the reason for the withdrawal" } },
    });
    expect(
      await actions.changeStatusAction(undefined, fd({ ...base, effectiveDate: "", reason: "Moved" })),
    ).toMatchObject({ ok: false, error: { code: "invalid", fields: { effectiveDate: "Enter a valid date" } } });
    expect(
      await actions.changeStatusAction(undefined, fd({ ...base, status: "enrolled", reason: "Moved" })),
    ).toMatchObject({ ok: false, error: { code: "invalid" } });
    expect(
      await actions.changeStatusAction(undefined, fd({ ...base, id: "not-a-uuid", reason: "Moved" })),
    ).toMatchObject({ ok: false, error: { code: "not_found" } });
    expect(await enrolmentRow(e.id)).toMatchObject({ status: "approved", version: e.version });
  });
});

describe("the student record's actions: authorize against the enrolment's institution first", () => {
  it("another centre's coordinator gets not found for a section and a photo, and nothing is stored", async () => {
    const e = await approved();
    const s = await studentRow(e.studentId);
    session.user = { ...as("academic_coordinator", RZG), id: COORD };
    expect(
      await actions.saveRecordAction(
        e.id,
        "father",
        fd({ version: String(s.version), familyId: s.familyId, familyVersion: "1", fatherName: "Crafted" }),
      ),
    ).toMatchObject({ ok: false, error: { code: "not_found" } });
    expect(await actions.savePhotoAction(e.id, await photoForm())).toMatchObject({
      ok: false,
      error: { code: "not_found" },
    });
    expect(storage.size).toBe(0);
    expect(await studentRow(e.studentId)).toEqual(s);
  });

  it("the centre's coordinator saves a section and a photo; a crafted section name and an empty photo are refused", async () => {
    const e = await approved();
    const s = await studentRow(e.studentId);
    session.user = { ...as("academic_coordinator", RLC), id: COORD };
    expect(
      await actions.saveRecordAction(e.id, "constructor" as never, fd({ version: String(s.version) })),
    ).toMatchObject({ ok: false, error: { code: "not_found" } });
    expect(await actions.savePhotoAction(e.id, new FormData())).toMatchObject({
      ok: false,
      error: { code: "invalid", fields: { photo: "Choose a photo" } },
    });
    expect(
      await actions.saveRecordAction(
        e.id,
        "father",
        fd({ version: String(s.version), familyId: s.familyId, familyVersion: "1", fatherName: "New Father" }),
      ),
    ).toEqual({ ok: true });
    expect(await actions.savePhotoAction(e.id, await photoForm())).toEqual({ ok: true });
    const t = await studentRow(e.studentId);
    expect(t.photoPath).toMatch(new RegExp(`^students/${e.studentId}/photo-[0-9a-f]{12}\\.jpg$`));
    expect(storage.has(`photos/${t.photoPath}`)).toBe(true);
  });
});

describe("what is the family's, saved from one child's page (DR-05, DR-42)", () => {
  const versions = async (id: string) => {
    const all = await db().select({ kind: document.kind }).from(document).where(eq(document.enrolmentId, id));
    return Object.fromEntries(
      (["admission_letter", "id_card", "ot_card"] as const).map((k) => [k, all.filter((d) => d.kind === k).length]),
    );
  };
  const marks = async (ids: string[]) =>
    (await db().select().from(enrolment).where(inArray(enrolment.id, ids))).map((e) => e.transportCheck);
  const familyRow = async (studentId: string) =>
    (
      await db()
        .select()
        .from(family)
        .where(eq(family.id, await familyOf(studentId)))
    )[0]!;
  const versionsOf = async (studentId: string) => ({
    version: String((await studentRow(studentId)).version),
    familyId: (await familyRow(studentId)).id,
    familyVersion: String((await familyRow(studentId)).version),
  });
  /** The Student section as the page posts it: the Email is shown there, not posted. */
  const studentForm = async (studentId: string, over: Record<string, string> = {}) => {
    const s = await studentRow(studentId);
    return fd({
      version: String(s.version),
      studentName: s.fullName,
      dob: s.dob,
      gender: s.gender,
      nationalityState: s.nationalityState!,
      mobile: s.mobile!,
      ...over,
    });
  };

  it("reaches the siblings at once, with new documents at the saving institution alone, and marks a new home", async () => {
    const email = `${TAG}-family@example.com`;
    const mine = await approved({ email });
    const here = await approved({ email });
    const there = await approved({ email, institutionId: RZG, gradeId: await gradeId("KG-1"), dob: "2022-05-01" });
    const [d] = await db()
      .insert(division)
      .values({
        institutionId: RLC,
        academicYearId: YEAR,
        programId: JUNIOR,
        gradeId: await gradeId("GRADE-7"),
        name: TAG,
        capacity: 25,
      })
      .returning();
    divisions.push(d!.id);
    expect((await allocateDivision(COORD, { divisionId: d!.id, enrolment: [here.id] })).ok).toBe(true);
    await withActor(OFFICER, "test", (tx) =>
      tx
        .update(enrolment)
        .set({ transportOptIn: true, pickupPoint: "Example gate" })
        .where(inArray(enrolment.id, [here.id, there.id])),
    );
    const [before, others] = [await versions(here.id), await versions(there.id)];
    expect(before).toEqual({ admission_letter: 1, id_card: 1, ot_card: 1 });
    session.user = as("admission_officer", RLC);

    const father = { fatherName: "Fictional Father", fatherMobile: "+971 50 111 2222" };
    const posted = fd({ ...(await versionsOf(mine.studentId)), ...father });
    expect(await actions.saveRecordAction(mine.id, "father", posted)).toEqual({ ok: true });
    expect((await studentRecord(here.id, session.user as AuthUser))!.record.fatherMobile).toBe("+971501112222");
    expect((await studentRecord(there.id, session.user as AuthUser))!.record.fatherMobile).toBe("+971501112222");
    expect(await versions(here.id)).toEqual({ admission_letter: 2, id_card: 2, ot_card: 2 });
    expect(await versions(there.id)).toEqual(others);
    expect(await marks([here.id, there.id])).toEqual([null, null]);

    const school = {
      ...(await versionsOf(mine.studentId)),
      previousSchool: "NIL",
      completedClass: "NIL",
      areaId: mine.areaId!,
      villaDetails: "Villa 77",
    };
    expect(await actions.saveRecordAction(mine.id, "school", fd(school))).toEqual({ ok: true });
    expect(await marks([here.id, there.id])).toEqual(["address", "address"]);
    expect(await versions(there.id)).toEqual(others);
  });

  it("shows the family's email in the Student section and takes none there (stage 4, task 3.2)", async () => {
    const email = `${TAG}-login@example.com`;
    const mine = await approved({ email });
    const sibling = await approved({ email });
    session.user = as("admission_officer", RLC);
    expect((await studentRecord(sibling.id, session.user as AuthUser))!.record.email).toBe(email.toLowerCase());
    const written = async () => [await studentRow(mine.studentId), await familyRow(mine.studentId)];
    const before = await written();
    const posted = await studentForm(mine.studentId, { email: `${TAG}-other@example.com` });
    expect(await actions.saveRecordAction(mine.id, "student", posted)).toMatchObject({
      ok: false,
      error: { code: "invalid" },
    });
    expect(await written()).toEqual(before);
    // the section itself saves, and leaves the family's record alone
    expect(await actions.saveRecordAction(mine.id, "student", await studentForm(mine.studentId))).toEqual({ ok: true });
    expect(await familyRow(mine.studentId)).toEqual(before[1]);
  });
});

describe("a child's years apart (DR-06, DR-63, DR-71)", () => {
  const DAY = "2027-10-15";
  let a: School;
  let b: School; // the other institution
  beforeAll(async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: new Date("2027-10-10T08:00:00Z") });
    a = await school("YRA");
    b = await school("YRB");
  }, 60_000);
  afterAll(async () => {
    vi.useRealTimers();
    await cleanSchools([a?.id, b?.id].filter((id) => id !== undefined));
  }, 60_000);

  /** A rider of this year, and the same child approved for next year, both with a place on a bus. */
  async function twoYears() {
    const area = a.areas.Baniyas!;
    const now = await rider(a.id, area);
    const later = await nextYear(now, a, { areaId: area });
    const routeId = await addRoute(a.id, await addBus([a.id]), [area]);
    for (const enrolmentId of [now, later]) {
      const placed = await placeStudent(coordinator(a.id), { enrolmentId, routeId, reason: undefined });
      expect(placed).toMatchObject({ ok: true });
    }
    return { now, later };
  }
  const change = async (id: string, status: "withdrawn" | "completed" | "approved", effectiveDate = DAY) =>
    changeStatus(SUPER, {
      id,
      version: (await enrolmentRow(id)).version,
      status,
      effectiveDate,
      reason: status === "withdrawn" ? "Family moved abroad" : null,
    });
  const personOf = async (enrolmentId: string) => {
    const { status, statusOn } = await studentRow((await enrolmentRow(enrolmentId)).studentId);
    return { status, statusOn };
  };
  const notes = (id: string) => db().select().from(feeChangeNote).where(eq(feeChangeNote.enrolmentId, id));
  const year = async (id: string) => ({ ...(await untouched([id])), places: await placeRows(id) });

  it("next year's place withdrawn alone leaves this year and the person as they are", async () => {
    const { now, later } = await twoYears();
    const [was, person] = [await year(now), await personOf(now)];
    expect(await change(later, "withdrawn")).toEqual({ ok: true });
    expect((await enrolmentRow(later)).status).toBe("withdrawn");
    expect(await year(now)).toEqual(was);
    expect(await personOf(now)).toEqual(person);
  });

  it("this year withdrawn takes next year's with it; a return brings back this year alone", async () => {
    const { now, later } = await twoYears();
    await payOn(later, 500, "2027-10-10");
    const monthsOf = async (id: string) => (await year(id)).lines.map((l) => [l.id, l.monthMask]);
    const charged = await monthsOf(now);
    await db().insert(transportRequest).values({
      enrolmentId: later,
      institutionId: a.id,
      academicYearId: a.next,
      kind: "stop",
      months: ALL_MONTHS,
      askedBy: SUPER,
    });

    expect(await change(now, "withdrawn")).toEqual({ ok: true, alsoWithdrawn: ["2028-2029"], certificate: now });
    expect(await enrolmentRow(later)).toMatchObject({
      status: "withdrawn",
      statusReason: "Family moved abroad",
      statusEffectiveDate: DAY,
    });
    const { lines, places } = await year(later);
    expect(lines.map((l) => l.monthMask)).toEqual([0, 0]); // tuition and transport
    expect(places[0]!.cancelledAt).not.toBeNull(); // it had not begun
    const [asked] = await db().select().from(transportRequest).where(eq(transportRequest.enrolmentId, later));
    expect(asked!.outcome).toBe("closed");
    expect((await studentFees(ADMIN, later, "2027-10-20"))!.terms[0]!.state).toBe("Overpaid");
    expect([(await notes(now)).length, (await notes(later)).length]).toEqual([1, 1]);
    expect(await personOf(now)).toEqual({ status: "withdrawn", statusOn: DAY });

    const theirs = await year(later);
    expect(await change(now, "approved", "2027-10-20")).toEqual({ ok: true });
    expect((await enrolmentRow(now)).status).toBe("approved");
    expect(await monthsOf(now)).toEqual(charged);
    expect(await year(later)).toEqual(theirs);
    expect(await personOf(now)).toEqual({ status: "active", statusOn: "2027-10-20" });
  });

  it("a withdrawal refused as stale leaves the later year and the person as they are", async () => {
    const { now, later } = await twoYears();
    const [was, theirs, person] = [await year(now), await year(later), await personOf(now)];
    const input = { id: now, version: 0, status: "withdrawn" as const, effectiveDate: DAY, reason: "Moved" };
    expect(await changeStatus(SUPER, input)).toMatchObject({ ok: false, error: { code: "stale" } });
    expect([await year(now), await year(later), await personOf(now)]).toEqual([was, theirs, person]);
  });

  it("waits for an approval of next year that is under way, and withdraws that place too", async () => {
    const now = await rider(a.id, a.areas.Baniyas!);
    const later = await nextYear(now, a, { areaId: a.areas.Baniyas! });
    const [place] = await db().delete(enrolment).where(eq(enrolment.id, later)).returning();
    let leaving: ReturnType<typeof change> | undefined;
    await withActor(SUPER, "test", async (tx) => {
      // an approval holds the child's row, and only then adds next year's
      await tx.execute(sql`select id from student where id = ${place!.studentId} for update`);
      leaving = change(now, "withdrawn");
      expect(await waiterFor(sql`locktype = 'transactionid'`)).not.toBeNull();
      await tx.insert(enrolment).values(place!);
    });
    expect(await leaving).toEqual({ ok: true, alsoWithdrawn: ["2028-2029"], certificate: now });
    expect((await enrolmentRow(later)).status).toBe("withdrawn");
  });

  it("a later place at the other institution is withdrawn too, and the action's answer names its year", async () => {
    const now = await rider(a.id, a.areas.Baniyas!);
    const later = await nextYear(now, b, { areaId: b.areas.Baniyas! });
    session.user = as("super_admin");
    const form = fd({
      id: now,
      version: String((await enrolmentRow(now)).version),
      status: "withdrawn",
      effectiveDate: DAY,
      reason: "Moved",
    });
    expect(await actions.changeStatusAction(undefined, form)).toEqual({
      ok: true,
      message: "Status updated. The place for 2028\u20132029 was withdrawn too.",
    });
    expect((await enrolmentRow(later)).status).toBe("withdrawn");
  });

  it("a completed year leaves the person's status and its day", async () => {
    const now = await rider(a.id, a.areas.Baniyas!);
    await withActor(SUPER, "test", (tx) =>
      tx.update(enrolment).set({ status: "enrolled" }).where(eq(enrolment.id, now)),
    );
    const person = await personOf(now);
    expect(await change(now, "completed")).toEqual({ ok: true });
    expect(await personOf(now)).toEqual(person);
  });
});
