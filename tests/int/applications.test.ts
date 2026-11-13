import "./setup";
import { and, eq, inArray, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { applicationsCsv } from "@/lib/applications/export";
import type { AuthUser } from "@/lib/authz";
import { dashboardData, listApplications, statusCounts } from "@/lib/db/applications";
import { db } from "@/lib/db/client";
import { rateLimit } from "@/lib/db/rate-limit";
import { application, area, changeLog, grade, rateLimit as rateLimitTable } from "@/lib/db/schema";
import { applicationInput } from "@/lib/validators/application";
import { submitApplication } from "@/lib/workflows/applications";

const RZG = "11111111-1111-4111-8111-111111111111";
const RLC = "22222222-2222-4222-8222-222222222222";
const BUDS = "44444444-4444-4444-8444-444444444444";
const JUNIOR = "55555555-5555-4555-8555-555555555555";

const admin: AuthUser = { id: "a", role: "super_admin", isActive: true, institutionIds: [] };
const officer = (...institutionIds: string[]): AuthUser => ({
  id: "o",
  role: "admission_officer",
  isActive: true,
  institutionIds,
});

const TAG = `m3test-${Date.now()}`; // every fixture name carries this so cleanup and assertions can find them
const created: string[] = [];
let kg1: string, grade3: string, baniyas: string;

const form = (over: Record<string, unknown>) => {
  const r = applicationInput.safeParse({
    admissionType: "new",
    siblingClaimed: "no",
    studentName: `${TAG} Student`,
    dob: "2021-03-04",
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
  return r.data;
};
async function submit(over: Record<string, unknown>) {
  const id = crypto.randomUUID();
  const r = await submitApplication(null, "public_form", id, form(over), null);
  if (!r.ok) throw new Error(r.error.message);
  created.push(id);
  return r;
}

beforeAll(async () => {
  const g = async (n: string) => (await db().select().from(grade).where(eq(grade.name, n)))[0].id;
  [kg1, grade3] = [await g("KG-1"), await g("GRADE-3")];
  baniyas = (await db().select().from(area).where(eq(area.name, "Baniyas")))[0].id;
  await submit({ institutionId: RZG, programId: BUDS, gradeId: kg1, studentName: `${TAG} Global Child` });
  await submit({
    institutionId: RLC,
    programId: JUNIOR,
    gradeId: grade3,
    studentName: `${TAG} Learning Child`,
    transportOptIn: "yes",
  });
});
afterAll(async () => {
  await db().delete(application).where(inArray(application.id, created));
  await db().delete(rateLimitTable);
});

const names = (rows: { studentName: string }[]) =>
  rows
    .filter((r) => r.studentName.startsWith(TAG))
    .map((r) => r.studentName.replace(`${TAG} `, ""))
    .sort();
const mine = { q: TAG };

describe("scope: every list is filtered through the caller's institutions", () => {
  it("super admin sees both institutions", async () => {
    expect(names(await listApplications(admin, mine))).toEqual(["Global Child", "Learning Child"]);
  });
  it("a Raiz Global officer sees the Raiz Global form and not the Raiz Learning Centre one", async () => {
    expect(names(await listApplications(officer(RZG), mine))).toEqual(["Global Child"]);
  });
  it("a Raiz Learning Centre-only officer does not see the Raiz Global form", async () => {
    expect(names(await listApplications(officer(RLC), mine))).toEqual(["Learning Child"]);
  });
  it("an officer with both sees both, with the institution on each row", async () => {
    const rows = await listApplications(officer(RZG, RLC), mine);
    expect(names(rows)).toEqual(["Global Child", "Learning Child"]);
    expect(new Set(rows.map((r) => r.institutionName))).toEqual(new Set(["Raiz Global", "Raiz Learning Centre"]));
  });
  it("an officer with no institution sees nothing, and cannot widen scope with an institution filter", async () => {
    expect(await listApplications(officer(), mine)).toEqual([]);
    expect(names(await listApplications(officer(RLC), { ...mine, institutionId: RZG }))).toEqual([]);
  });
  it("counters and per-institution counts honour the scope too", async () => {
    const lc = await dashboardData(officer(RLC));
    expect(lc!.perInstitution.map((i) => i.name)).toEqual(["Raiz Learning Centre"]);
    const all = await dashboardData(admin);
    expect(all!.perInstitution.map((i) => i.name)).toEqual(["Raiz Global", "Raiz Learning Centre"]);
    expect((await statusCounts(officer(RZG), mine)).submitted).toBe(1);
    expect((await statusCounts(officer(), mine)).all).toBe(0);
    expect((await dashboardData(officer()))!.perInstitution).toEqual([]);
  });
  it("the export contains only the caller's institutions and no contact details", async () => {
    const csv = await applicationsCsv(officer(RZG), mine);
    expect(csv).toContain("Global Child");
    expect(csv).not.toContain("Learning Child");
    expect(csv).not.toMatch(/Fictional Father|parent@example|\+971/);
    expect(await applicationsCsv(admin, mine)).toContain("Learning Child");
  });
});

describe("filters, search and flags", () => {
  it("filters by type, status tab and search; LIKE wildcards in the search are literal", async () => {
    expect(names(await listApplications(admin, { ...mine, status: "submitted" }))).toHaveLength(2);
    expect(names(await listApplications(admin, { ...mine, status: "enrolled" }))).toEqual([]);
    expect(names(await listApplications(admin, { ...mine, type: "re_registration" }))).toEqual([]);
    expect(await listApplications(admin, { q: "%" })).toEqual([]);
    expect(await listApplications(admin, { q: TAG.replace("-", "_") })).toEqual([]); // "_" must not match "-"
    expect(names(await listApplications(admin, { q: `${TAG} Global` }))).toEqual(["Global Child"]);
  });
  it("transport column carries the zone and its monthly price", async () => {
    const lc = (await listApplications(admin, mine)).find((r) => r.studentName.endsWith("Learning Child"))!;
    expect([lc.areaName, lc.transportOptIn, lc.transportMonthly]).toEqual(["Baniyas", true, 330]);
  });
  it("computes the four flags on read", async () => {
    await submit({
      institutionId: RLC,
      programId: JUNIOR,
      gradeId: grade3,
      studentName: `${TAG} Flagged`,
      dob: "2015-01-01",
      siblingClaimed: "yes",
      siblingClaimText: "Elder · GRADE-9 · Raiz LC",
      emiratesId: "784-2015-1234567-1",
      emiratesIdValidTo: "2020-01-01",
    });
    await submit({
      institutionId: RLC,
      programId: JUNIOR,
      gradeId: grade3,
      studentName: ` ${TAG} FLAGGED `,
      dob: "2015-01-01",
    });
    const flagged = await listApplications(admin, { q: `${TAG} Flagged` });
    expect(flagged).toHaveLength(2);
    expect(flagged.find((r) => r.siblingClaimed)!.flags).toEqual([
      "sibling_to_verify",
      "emirates_id_expired",
      "photo_missing",
      "duplicate",
    ]);
    expect(flagged.find((r) => !r.siblingClaimed)!.flags).toEqual(["photo_missing", "duplicate"]);
  });
});

describe("integrity", () => {
  it("refuses a grade from a program the institution does not run", async () => {
    await expect(
      submitApplication(
        null,
        "public_form",
        crypto.randomUUID(),
        form({ institutionId: RZG, programId: JUNIOR, gradeId: grade3 }),
        null,
      ),
    ).rejects.toMatchObject({ cause: { code: "23503" } });
  });
  it("writes the submission to the audit log with no actor (public form)", async () => {
    const [log] = await db()
      .select()
      .from(changeLog)
      .where(and(eq(changeLog.tableName, "application"), eq(changeLog.rowId, created[0])));
    expect(log).toMatchObject({ action: "insert", actorUserId: null, reason: "public_form" });
  });
});

describe("rate limit (ADR-011)", () => {
  it("lets exactly `max` of a concurrent burst through, per caller", async () => {
    const burst = await Promise.all(Array.from({ length: 30 }, () => rateLimit("apply", "203.0.113.7", 10, 600)));
    expect(burst.filter(Boolean)).toHaveLength(10);
    expect(await rateLimit("apply", "203.0.113.8", 10, 600)).toBe(true); // another caller is unaffected
  });
  it("opens a new window once the old one has expired", async () => {
    await rateLimit("apply", "203.0.113.9", 1, 600);
    expect(await rateLimit("apply", "203.0.113.9", 1, 600)).toBe(false);
    await db()
      .update(rateLimitTable)
      .set({ windowStart: sql`now() - interval '11 minutes'` });
    expect(await rateLimit("apply", "203.0.113.9", 1, 600)).toBe(true);
  });
});
