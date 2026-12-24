import "./setup";
import { rolesFor } from "./users";
import type { Role } from "@/lib/authz";
import { and, eq, isNull } from "drizzle-orm";
import { afterAll, describe, expect, it, vi } from "vitest";
import type { SessionUser } from "@/lib/auth";
import { db } from "@/lib/db/client";
import { allocatedStudent } from "@/lib/db/divisions";
import { academicYear, division, document, enrolment, grade, staffMember } from "@/lib/db/schema";
import { approveApplication } from "@/lib/workflows/approve";
import { yearAt } from "./books";
import { fixtures, dropDivisions, YEAR_RZG } from "./forms";

// The real server actions, with only the session and Next's cache stubbed: what a crafted request would reach.
const session = vi.hoisted(() => ({ user: null as unknown }));
vi.mock("@/lib/auth", () => ({ requireUser: async () => session.user }));
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));
const masters = await import("@/lib/actions/masters");
const actions = await import("@/lib/actions/divisions");

const RZG = "11111111-1111-4111-8111-111111111111";
const RLC = "22222222-2222-4222-8222-222222222222";
const TAG = `m7act-${Date.now()}`;
const as = (role: Role, ...institutionIds: string[]): SessionUser => ({
  id: role === "super_admin" ? "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa" : "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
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
const created: string[] = [];
let nextYearId: string | undefined;
afterAll(async () => {
  await f.cleanup(); // enrolments first: they reference the divisions
  if (created.length) await dropDivisions(created);
  if (nextYearId) await db().delete(academicYear).where(eq(academicYear.id, nextYearId));
});
const gradeId = async (name: string) => (await db().select().from(grade).where(eq(grade.name, name)))[0].id;
const named = async (name: string) =>
  (
    await db()
      .select()
      .from(division)
      .where(and(eq(division.name, name), isNull(division.removedAt)))
  )[0];

describe("staff members are a master: super admin only", () => {
  it("refuses a coordinator, even of that institution", async () => {
    session.user = as("academic_coordinator", RLC);
    const r = await masters.saveStaffMembersAction(RLC, fd({ "newMember.name": `${TAG} Teacher` }));
    expect(r.ok).toBe(false);
    expect(
      await db()
        .select()
        .from(staffMember)
        .where(eq(staffMember.fullName, `${TAG} Teacher`)),
    ).toEqual([]);
  });
});

describe("divisions are managed only within the coordinator's own institutions", () => {
  it("creates for the centre's coordinator; another centre's coordinator and an officer get not_found", async () => {
    const g7 = await gradeId("GRADE-7");
    const form = (name: string) => fd({ name, capacity: "25", classTeacherId: "" });

    session.user = as("academic_coordinator", RZG);
    expect(await actions.createDivisionAction(RLC, g7, undefined, form(`${TAG}-X`))).toMatchObject({
      ok: false,
      error: { code: "not_found" },
    });
    // one without a year answers the same: whether a year is set up there is not theirs to know
    expect(await actions.createDivisionAction(crypto.randomUUID(), g7, undefined, form(`${TAG}-X`))).toMatchObject({
      ok: false,
      error: { code: "not_found" },
    });
    session.user = as("admission_officer", RLC);
    expect((await actions.createDivisionAction(RLC, g7, undefined, form(`${TAG}-X`))).ok).toBe(false);
    expect(await named(`${TAG}-X`)).toBeUndefined();

    session.user = as("academic_coordinator", RLC);
    expect((await actions.createDivisionAction(RLC, g7, undefined, form(`${TAG}-X`))).ok).toBe(true);
    const d = await named(`${TAG}-X`);
    created.push(d.id);

    session.user = as("academic_coordinator", RZG);
    const save = fd({ name: d.name, capacity: "5", classTeacherId: "" });
    expect(await actions.saveDivisionAction(d.id, save)).toMatchObject({ ok: false, error: { code: "not_found" } });
    expect(await actions.saveDivisionAction("not-a-uuid", save)).toMatchObject({ ok: false });
    expect((await named(`${TAG}-X`)).capacity).toBe(25);
  });

  it("makes the class in the school year picked, and refuses another institution's", async () => {
    nextYearId = await yearAt(RLC, { label: "2028-2029", startDate: "2028-04-01", endDate: "2029-03-31" });
    const g7 = await gradeId("GRADE-7");
    const form = (academicYearId: string) => fd({ name: `${TAG}-N`, capacity: "25", academicYearId });
    session.user = as("academic_coordinator", RLC);
    expect(await actions.createDivisionAction(RLC, g7, undefined, form(YEAR_RZG))).toMatchObject({
      ok: false,
      error: { code: "no_year" },
    });
    expect((await actions.createDivisionAction(RLC, g7, undefined, form(nextYearId))).ok).toBe(true);
    const d = await named(`${TAG}-N`);
    created.push(d.id);
    expect(d.academicYearId).toBe(nextYearId);
  });

  it("Remove division: another centre's coordinator and an officer get not_found; the centre's own removes it", async () => {
    const g7 = await gradeId("GRADE-7");
    session.user = as("academic_coordinator", RLC);
    const form = fd({ name: `${TAG}-R`, capacity: "25", classTeacherId: "" });
    expect((await actions.createDivisionAction(RLC, g7, undefined, form)).ok).toBe(true);
    const d = await named(`${TAG}-R`);
    created.push(d.id);

    session.user = as("academic_coordinator", RZG);
    expect(await actions.removeDivisionAction(d.id)).toMatchObject({ ok: false, error: { code: "not_found" } });
    session.user = as("admission_officer", RLC);
    expect(await actions.removeDivisionAction(d.id)).toMatchObject({ ok: false, error: { code: "not_found" } });
    expect(await actions.removeDivisionAction("not-a-uuid")).toMatchObject({ ok: false, error: { code: "not_found" } });
    expect((await named(`${TAG}-R`)).id).toBe(d.id);

    session.user = as("academic_coordinator", RLC);
    expect(await actions.removeDivisionAction(d.id)).toEqual({ ok: true, message: `Division ${TAG}-R removed.` });
    expect(await named(`${TAG}-R`)).toBeUndefined();
  });
});

describe("allocation is scoped to the division's institution", () => {
  it("another centre's coordinator gets not_found and nothing moves; the centre's own coordinator allocates", async () => {
    const id = await f.submit();
    await f.confirm(id);
    const approved = await approveApplication("dddddddd-dddd-4ddd-8ddd-dddddddddddd", id);
    if (!approved.ok) throw new Error(approved.error.message);
    const [e] = await db().select().from(enrolment).where(eq(enrolment.applicationId, id));
    session.user = as("academic_coordinator", RLC);
    await actions.createDivisionAction(RLC, e.gradeId, undefined, fd({ name: `${TAG}-Y`, capacity: "25" }));
    const d = await named(`${TAG}-Y`);
    created.push(d.id);
    const form = fd({ divisionId: d.id, [`enrolment.${e.id}`]: "on" });

    session.user = as("academic_coordinator", RZG);
    expect(await actions.allocateAction(undefined, form)).toMatchObject({ ok: false, error: { code: "not_found" } });
    expect((await db().select().from(enrolment).where(eq(enrolment.id, e.id)))[0].status).toBe("approved");

    session.user = as("academic_coordinator", RLC);
    expect(await actions.allocateAction(undefined, fd({ divisionId: d.id }))).toMatchObject({
      ok: false,
      error: { message: "Tick the students to allocate first" },
    });
    expect(await actions.allocateAction(undefined, form)).toEqual({ ok: true, message: `Allocated 1 to ${d.name}.` });
    expect((await db().select().from(enrolment).where(eq(enrolment.id, e.id)))[0].status).toBe("enrolled");
  });

  // Owner, 24 Nov 2026: allocating from /allocate opens a dialog with the student's own ID and OT cards to print.
  it("Allocate on /allocate opens the Allocated dialog: the student, the division and their cards, in scope only", async () => {
    const id = await f.submit();
    await f.confirm(id);
    const approved = await approveApplication("dddddddd-dddd-4ddd-8ddd-dddddddddddd", id);
    if (!approved.ok) throw new Error(approved.error.message);
    const [e] = await db().select().from(enrolment).where(eq(enrolment.applicationId, id));
    session.user = as("academic_coordinator", RLC);
    await actions.createDivisionAction(RLC, e.gradeId, undefined, fd({ name: `${TAG}-Z`, capacity: "1" }));
    const d = await named(`${TAG}-Z`);
    created.push(d.id);
    const coordinator = as("academic_coordinator", RLC);

    expect(await allocatedStudent(coordinator, e.id)).toBeNull(); // approved, no division yet: nothing to print

    // a refusal answers in place; success leaves for the dialog
    session.user = as("academic_coordinator", RZG);
    const form = fd({ divisionId: d.id, [`enrolment.${e.id}`]: "on" });
    expect(await actions.allocateOneAction(undefined, form)).toMatchObject({ ok: false, error: { code: "not_found" } });
    session.user = coordinator;
    await expect(actions.allocateOneAction(undefined, form)).rejects.toMatchObject({
      digest: expect.stringContaining(`/allocate?allocated=${e.id}`),
    });

    const cards = await db().select().from(document).where(eq(document.enrolmentId, e.id));
    const card = (kind: string) => cards.find((c) => c.kind === kind)!.id;
    expect(await allocatedStudent(coordinator, e.id)).toMatchObject({
      grade: "GRADE-7",
      division: d.name,
      allocated: 1,
      capacity: 1,
      idCard: card("id_card"),
      otCard: card("ot_card"),
    });
    expect(await allocatedStudent(as("super_admin"), e.id)).not.toBeNull();
    // another centre's coordinator, an officer, and a malformed id: no dialog
    expect(await allocatedStudent(as("academic_coordinator", RZG), e.id)).toBeNull();
    expect(await allocatedStudent(as("admission_officer", RLC), e.id)).toBeNull();
    expect(await allocatedStudent(coordinator, "not-a-uuid")).toBeNull();
  });
});
