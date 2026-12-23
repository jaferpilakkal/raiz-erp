import "./setup";
import { rolesFor } from "./users";
import type { Role } from "@/lib/authz";
import { eq, inArray } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, expectTypeOf, it, vi } from "vitest";
import type { SessionUser } from "@/lib/auth";
import { db } from "@/lib/db/client";
import { application, grade } from "@/lib/db/schema";
import { applicationInput } from "@/lib/validators/application";
import { submitApplication } from "@/lib/workflows/applications";
import { areaId, YEAR } from "./forms";

// The real server actions, with only the session and Next's cache stubbed: what a crafted request would reach.
const session = vi.hoisted(() => ({ user: null as unknown }));
vi.mock("@/lib/auth", () => ({ requireUser: async () => session.user }));
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));
const actions = await import("@/lib/actions/review");

const RZG = "11111111-1111-4111-8111-111111111111";
const RLC = "22222222-2222-4222-8222-222222222222";
const JUNIOR = "55555555-5555-4555-8555-555555555555";
const as = (role: Role, ...institutionIds: string[]): SessionUser => ({
  id: role === "admission_officer" ? "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb" : "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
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

let lcForm: string;
let grade3: string;
const created: string[] = [];

beforeAll(async () => {
  grade3 = (await db().select().from(grade).where(eq(grade.name, "GRADE-3")))[0].id;
  const baniyas = await areaId("Baniyas");
  const r = applicationInput.parse({
    institutionId: RLC,
    programId: JUNIOR,
    gradeId: grade3,
    admissionType: "new",
    siblingClaimed: "no",
    studentName: `m4act-${Date.now()} Child`,
    dob: "2019-03-04",
    gender: "boy",
    nationalityState: "Indian, Kerala",
    email: "parent@example.com",
    mobile: "+971 50 000 0000",
    fatherName: "Fictional Father",
    areaId: baniyas,
    villaDetails: "Villa 1",
    transportOptIn: "no",
  });
  const s = await submitApplication(null, "public_form", r, null);
  if (!s.ok) throw new Error(s.error.message);
  lcForm = s.id;
  created.push(s.id);
});
afterAll(async () => {
  await db().delete(application).where(inArray(application.id, created));
});
beforeEach(() => {
  session.user = as("admission_officer", RZG); // a Raiz Global officer, unless a test says otherwise
});

/** Every mutating review action, called with a given id. */
const everyAction = (id: string) => ({
  confirm: () =>
    actions.confirmAction(
      id,
      undefined,
      fd({
        version: "1",
        gradeId: grade3,
        admissionType: "new",
        admissionNo: "RZ-2027-901",
        admissionDate: "2026-11-14",
      }),
    ),
  saveConfirm: () =>
    actions.saveConfirmAction(
      id,
      fd({
        version: "1",
        gradeId: grade3,
        admissionType: "new",
        admissionNo: "RZ-2027-902",
        admissionDate: "2026-11-14",
      }),
    ),
  section: () => actions.saveSectionAction(id, "father", fd({ version: "1", fatherName: "Crafted" })),
  requestInfo: () => actions.requestInfoAction(id, undefined, fd({ note: "Crafted" })),
  infoReceived: () => actions.infoReceivedAction(id, undefined, fd({})),
  reject: () => actions.rejectAction(id, undefined, fd({ reason: "Crafted" })),
  verdict: () => actions.siblingVerdictAction(id, undefined, fd({ verdict: "not_eligible" })),
});

describe("crafted ids sent to the server (M3 lesson: scope covers every action)", () => {
  it("a Raiz Global officer cannot touch a Raiz Learning Centre form by sending its id", async () => {
    for (const [name, run] of Object.entries(everyAction(lcForm)))
      expect(await run(), name).toMatchObject({ ok: false, error: { code: "not_found" } });
    const r = (await db().select().from(application).where(eq(application.id, lcForm)))[0];
    expect(r).toMatchObject({ status: "submitted", admissionNo: null, fatherName: "Fictional Father", version: 1 });
  });

  it("an academic coordinator of that institution cannot either", async () => {
    session.user = as("academic_coordinator", RLC);
    for (const [name, run] of Object.entries(everyAction(lcForm)))
      expect(await run(), name).toMatchObject({ ok: false, error: { code: "not_found" } });
  });

  it("malformed ids, unknown ids and an unknown section are typed refusals, never a crash", async () => {
    session.user = as("admission_officer", RLC);
    for (const id of ["not-a-uuid", crypto.randomUUID()])
      for (const [name, run] of Object.entries(everyAction(id)))
        expect(await run(), `${name} ${id}`).toMatchObject({ ok: false, error: { code: "not_found" } });
    expect(await actions.saveSectionAction(lcForm, "__proto__" as "father", fd({ version: "1" }))).toMatchObject({
      ok: false,
      error: { code: "invalid" },
    });
  });

  it("the officer of that institution can (positive control)", async () => {
    session.user = as("admission_officer", RLC);
    expect(await actions.requestInfoAction(lcForm, undefined, fd({ note: "Send the photo" }))).toEqual({ ok: true });
    expect(await actions.infoReceivedAction(lcForm, undefined, fd({}))).toEqual({ ok: true });
  });
});

describe("crafted bodies (M4 review)", () => {
  beforeEach(() => {
    session.user = as("admission_officer", RLC);
  });

  it("extra keys on a section save are refused; status, scope and number stay untouched", async () => {
    const before = (await db().select().from(application).where(eq(application.id, lcForm)))[0];
    const crafted = fd({
      version: String(before.version),
      fatherName: "Crafted",
      status: "approved",
      institutionId: RZG,
      admissionNo: "RZ-2027-999",
    });
    expect(await actions.saveSectionAction(lcForm, "father", crafted)).toMatchObject({
      ok: false,
      error: { code: "invalid" },
    });
    const after = (await db().select().from(application).where(eq(application.id, lcForm)))[0];
    expect(after).toEqual(before);
  });

  it("a form argument that is not FormData is a typed refusal, not a crash", async () => {
    const notForm = 42 as unknown as FormData;
    expect(await actions.requestInfoAction(lcForm, undefined, notForm)).toMatchObject({ ok: false });
    expect(await actions.saveSectionAction(lcForm, "father", notForm)).toMatchObject({ ok: false });
  });

  it("a NUL character typed into a field is dropped, not a database error", async () => {
    const v = (await db().select().from(application).where(eq(application.id, lcForm)))[0].version;
    const r = await actions.saveSectionAction(
      lcForm,
      "father",
      fd({ version: String(v), fatherName: "Fictional\u0000 Father" }),
    );
    expect(r).toEqual({ ok: true });
    const after = (await db().select().from(application).where(eq(application.id, lcForm)))[0];
    expect(after.fatherName).toBe("Fictional Father");
  });
});

describe("sibling search action (roadmap M4 done means)", () => {
  it("a Raiz Global officer finds a Raiz Learning Centre pupil and gets only the five fields", async () => {
    const r = await actions.searchSiblingsAction("Omar");
    expect(r.ok).toBe(true);
    const hit = r.ok ? r.hits.find((h) => h.admissionNo === "RZ-2023-044") : undefined;
    expect(hit).toEqual({
      fullName: "Omar Rahman",
      admissionNo: "RZ-2023-044",
      gradeName: "GRADE-9",
      institutionName: "Raiz Learning Centre",
      institutionTone: "purple",
      active: true,
    });
  });

  it("takes the form's school year, and refuses one that is no id", async () => {
    const r = await actions.searchSiblingsAction("RZ-2023-044", YEAR); // the seed's Omar has no place that year
    expect(r.ok && r.hits).toEqual([expect.objectContaining({ active: false })]);
    expect(await actions.searchSiblingsAction("Omar", "x")).toMatchObject({ ok: false, error: { code: "invalid" } });
  });

  it("the action's return type carries exactly the five fields (checked by tsc)", () => {
    type Result = Awaited<ReturnType<typeof actions.searchSiblingsAction>>;
    type Hit = Extract<Result, { ok: true }>["hits"][number];
    expectTypeOf<Hit>().toEqualTypeOf<{
      fullName: string;
      admissionNo: string;
      gradeName: string | null;
      institutionName: string | null;
      institutionTone: "green" | "purple" | null;
      active: boolean;
    }>();
  });

  it("a coordinator may not search; a too-short query is refused", async () => {
    session.user = as("academic_coordinator", RLC);
    expect(await actions.searchSiblingsAction("Omar")).toMatchObject({ ok: false, error: { code: "forbidden" } });
    session.user = as("admission_officer", RZG);
    expect(await actions.searchSiblingsAction("O")).toMatchObject({ ok: false, error: { code: "invalid" } });
  });
});
