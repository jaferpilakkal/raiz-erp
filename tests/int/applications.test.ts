import "./setup";
import { rolesFor } from "./users";
import { csvRows, xlsxRows } from "../xlsx";
import { and, eq, inArray, like, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { toCsv } from "@/lib/applications/csv";
import { applicationsExport } from "@/lib/applications/export";
import type { AuthUser } from "@/lib/authz";
import { listApplications, statusCounts, today } from "@/lib/db/applications";
import { dashboardData } from "@/lib/db/dashboard";
import { db } from "@/lib/db/client";
import { withActor } from "@/lib/db/with-actor";
import { rateLimit } from "@/lib/db/rate-limit";
import { application, changeLog, exportLog, grade, program, rateLimit as rateLimitTable } from "@/lib/db/schema";
import { admissionOptions } from "@/lib/db/admission-options";
import { applicationInput } from "@/lib/validators/application";
import { exportApplications, submitApplication } from "@/lib/workflows/applications";
import { cleanBooks, testBooks, yearAt } from "./books";
import { areaId, gradeId, OLD_YEAR } from "./forms";

const ADMIN_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const RZG = "11111111-1111-4111-8111-111111111111";
const RLC = "22222222-2222-4222-8222-222222222222";
const BUDS = "44444444-4444-4444-8444-444444444444";
const JUNIOR = "55555555-5555-4555-8555-555555555555";

const admin: AuthUser = { id: "a", ...rolesFor("super_admin", []), isActive: true, institutionIds: [] };
const officer = (...institutionIds: string[]): AuthUser => ({
  id: "o",
  ...rolesFor("admission_officer", institutionIds),
  isActive: true,
  institutionIds,
});

const TAG = `m3test-${Date.now()}`; // every fixture name carries this so cleanup and assertions can find them
const created: string[] = [];
let kg1: string, grade3: string, baniyas: string, baniyasRzg: string;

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
    areaId: over.institutionId === RZG ? baniyasRzg : baniyas,
    villaDetails: "Villa 1",
    transportOptIn: "no",
    ...over,
  });
  if (!r.success) throw new Error(JSON.stringify(r.error.issues));
  return r.data;
};
async function submit(over: Record<string, unknown>) {
  const r = await submitApplication(null, "public_form", form(over), null);
  if (!r.ok) throw new Error(r.error.message);
  created.push(r.id);
  return r;
}

beforeAll(async () => {
  [kg1, grade3] = [await gradeId("KG-1"), await gradeId("GRADE-3")];
  [baniyas, baniyasRzg] = [await areaId("Baniyas"), await areaId("Baniyas", RZG)];
  await submit({ institutionId: RZG, programId: BUDS, gradeId: kg1, studentName: `${TAG} Global Child` });
  await submit({
    institutionId: RLC,
    programId: JUNIOR,
    gradeId: grade3,
    studentName: `${TAG} Learning Child`,
    transportOptIn: "yes",
  });
});
const RL = `${TAG}-rl`; // rate-limit scope of this file only, so a concurrent e2e run keeps its counters
afterAll(async () => {
  await db().delete(application).where(inArray(application.id, created));
  await db()
    .delete(rateLimitTable)
    .where(like(rateLimitTable.key, `${RL}:%`));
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
    // officer in RLC, accountant in RZG: the submissions list follows the review grant only
    const mixed: AuthUser = {
      ...officer(RLC),
      grants: [
        { institutionId: RLC, role: "admission_officer" },
        { institutionId: RZG, role: "accountant" },
      ],
      institutionIds: [RLC, RZG],
    };
    expect(names(await listApplications(mixed, mine))).toEqual(["Learning Child"]);
  });
  it("counters and per-institution counts honour the scope too", async () => {
    const lc = await dashboardData(officer(RLC));
    expect(lc!.perInstitution.map((i) => i.name)).toEqual(["Raiz Learning Centre"]);
    const all = await dashboardData(admin);
    expect(all!.perInstitution.map((i) => i.name)).toEqual(["Raiz Global", "Raiz Learning Centre"]);
    expect((await statusCounts(officer(RZG), mine)).submitted).toBe(1);
    expect((await statusCounts(officer(), mine)).all).toBe(0);
    expect(await dashboardData(officer())).toBeNull();
  });
  it("a mixed user's dashboard counts each grant: officer in one institution, coordinator in the other", async () => {
    const mixed: AuthUser = {
      id: "m",
      isActive: true,
      superAdmin: false,
      grants: [
        { institutionId: RZG, role: "admission_officer" },
        { institutionId: RLC, role: "academic_coordinator" },
      ],
      institutionIds: [RZG, RLC],
    };
    const d = await dashboardData(mixed);
    expect(d!.perInstitution.map((i) => i.name)).toEqual(["Raiz Global", "Raiz Learning Centre"]);
    expect(d!.counts.all).toBe((await dashboardData(admin))!.counts.all);
  });
  it("the dashboard's institution filter narrows every figure and cannot widen the scope", async () => {
    const both = officer(RZG, RLC);
    const [all, lc, rg] = await Promise.all([
      dashboardData(both),
      dashboardData(both, { institutionId: RLC }),
      dashboardData(both, { institutionId: RZG }),
    ]);
    expect(lc!.perInstitution.map((i) => i.name)).toEqual(["Raiz Learning Centre"]);
    expect(rg!.perInstitution.map((i) => i.name)).toEqual(["Raiz Global"]);
    expect(lc!.counts.all + rg!.counts.all).toBe(all!.counts.all);
    expect(lc!.counts.submitted).toBeGreaterThan(0); // this file's Learning Child at least
    expect(lc!.intake.transport + rg!.intake.transport).toBe(all!.intake.transport);
    const other = (await dashboardData(officer(RLC), { institutionId: RZG }))!;
    expect(other.counts.all).toBe(0);
    expect(other.perInstitution).toEqual([]);
  });
  it("the export contains only the caller's institutions and no contact details", async () => {
    const list = await applicationsExport(officer(RZG), mine);
    const csv = toCsv(list.rows);
    expect(csv).toContain("Global Child");
    expect(csv).not.toContain("Learning Child");
    expect(csv).not.toMatch(/Fictional Father|parent@example|\+971/);
    expect(csv).toMatch(/,Submitted,Photo missing/); // labels, not enum keys
    expect(list.rows).toHaveLength(1);
    expect(list).toMatchObject({ title: "Submissions", filters: [`Search: ${TAG}`] });
    expect(toCsv((await applicationsExport(admin, mine)).rows)).toContain("Learning Child");
  });
  it("every export is recorded with who ran it, the filters and the row count", async () => {
    const seedOfficer = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb"; // Raiz Global only (supabase/seed.sql)
    const who = { ...officer(RZG), id: seedOfficer };
    const csv = (await exportApplications(who, mine)).toString();
    expect(csv).toContain("Global Child");
    const [log] = await db()
      .select()
      .from(exportLog)
      .where(and(eq(exportLog.actorUserId, seedOfficer), sql`${exportLog.filters}->>'q' = ${TAG}`));
    expect(log).toMatchObject({ what: "submissions_csv", rowCount: 1 });
    const [audit] = await db()
      .select()
      .from(changeLog)
      .where(and(eq(changeLog.tableName, "export_log"), eq(changeLog.rowId, log.id)));
    expect(audit).toMatchObject({ actorUserId: seedOfficer, reason: "export" });

    // ADR-041: the same rows as an Excel file and as a PDF, each recorded with its format
    expect(xlsxRows(await exportApplications(who, mine, "xlsx"))).toEqual(csvRows(csv));
    expect((await exportApplications(who, mine, "pdf")).subarray(0, 5).toString()).toBe("%PDF-");
    const logs = await db()
      .select()
      .from(exportLog)
      .where(and(eq(exportLog.actorUserId, seedOfficer), sql`${exportLog.filters}->>'q' = ${TAG}`));
    expect(logs.map((l) => [(l.filters as { format: string }).format, l.what, l.rowCount]).sort()).toEqual([
      ["csv", "submissions_csv", 1],
      ["pdf", "submissions_csv", 1],
      ["xlsx", "submissions_csv", 1],
    ]);
  });
  it("shows last year's forms only while they wait", async () => {
    const [cur] = await db().select().from(application).where(eq(application.id, created[1]));
    const old = async (name: string, over: Partial<typeof application.$inferInsert>) => {
      const [made] = await db()
        .insert(application)
        .values({
          ...cur,
          id: crypto.randomUUID(),
          reference: `${TAG}-${name}`,
          academicYearId: OLD_YEAR,
          studentName: `${TAG} ${name}`,
          ...over,
        })
        .returning();
      created.push(made.id);
    };
    await old("Waits Since Last Year", {});
    await old("Rejected Last Year", { status: "rejected", rejectionReason: "Fictional" });
    try {
      const listed = names(await listApplications(admin, mine));
      expect(listed).toContain("Waits Since Last Year");
      expect(listed).not.toContain("Rejected Last Year");
    } finally {
      await db()
        .delete(application)
        .where(inArray(application.id, created.splice(-2)));
    }
  });
});

describe("the school years a form may be for (A8)", () => {
  let place = "";
  let own: Record<string, string> = {}; // its own program, grade and area
  let now = "";
  const options = async (manual = false) =>
    (await admissionOptions(manual ? { institutionIds: [place] } : undefined)).institutions.find((i) => i.id === place);
  const day = (n: number) => new Date(Date.parse(today()) + n * 86_400_000).toISOString().slice(0, 10);
  const send = async (source: "public_form" | "manual", year?: string) => {
    const r = await submitApplication(
      source === "manual" ? ADMIN_ID : null,
      source,
      form({ ...own, institutionId: place, year }),
      null,
    );
    if (r.ok) created.push(r.id);
    return r;
  };
  const yearOfForm = async (r: Awaited<ReturnType<typeof send>>) =>
    r.ok ? (await db().select().from(application).where(eq(application.id, r.id)))[0].academicYearId : r.error.code;
  afterAll(async () => {
    await cleanBooks([place]);
  });

  it("closed: not offered to parents and refused on the server; the office still enters a form for the current year", async () => {
    ({ id: place } = await testBooks("APY", null));
    own = { gradeId: await gradeId("GRADE-3", place), areaId: await areaId("Baniyas", place) };
    const [g] = await db().select().from(grade).where(eq(grade.id, own.gradeId!));
    own.programId = g!.programId;
    now = await yearAt(place, { label: "2096-2097", startDate: day(-100), endDate: day(200) });
    expect(await options()).toBeUndefined();
    expect(await send("public_form")).toMatchObject({ ok: false, error: { code: "no_open_year" } });
    expect(await send("public_form", "2096-2097")).toMatchObject({ ok: false, error: { code: "no_open_year" } });
    expect((await options(true))?.years).toEqual(["2096-2097"]);
    expect(await yearOfForm(await send("manual"))).toBe(now);
  });

  it("one open: the form takes it, and a year that is not open is refused by name", async () => {
    const next = await yearAt(place, { label: "2097-2098", startDate: day(201), endDate: day(500), openOnForm: true });
    expect((await options())?.years).toEqual(["2097-2098"]);
    expect(await yearOfForm(await send("public_form"))).toBe(next);
    // the office has the current one too, though nobody is in it yet and the pages open on the next: it says which
    expect((await options(true))?.years).toEqual(["2096-2097", "2097-2098"]);
    expect(await send("manual")).toMatchObject({ ok: false, error: { code: "year_required", field: "year" } });
    expect(await yearOfForm(await send("manual", "2096-2097"))).toBe(now);
    expect(await send("public_form", "2096-2097")).toMatchObject({ ok: false, error: { code: "no_open_year" } });
  });

  it("two open: the year must be picked, and the form goes into the one picked", async () => {
    const last = await yearAt(place, { label: "2098-2099", startDate: day(501), endDate: day(800), openOnForm: true });
    expect((await options())?.years).toEqual(["2097-2098", "2098-2099"]);
    expect(await send("public_form")).toMatchObject({ ok: false, error: { code: "year_required", field: "year" } });
    expect(await yearOfForm(await send("public_form", "2098-2099"))).toBe(last);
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
    // the same child at the other institution, whose year is its own, and last year's form of a child of that name
    const twin = { studentName: `${TAG} Twice`, dob: "2021-05-05" };
    await submit({ institutionId: RZG, programId: BUDS, gradeId: kg1, ...twin });
    const rlc = await submit({ institutionId: RLC, programId: JUNIOR, gradeId: grade3, ...twin });
    const twice = async () => (await listApplications(admin, { q: `${TAG} Twice` })).map((r) => r.flags);
    expect((await twice()).every((x) => x.includes("duplicate"))).toBe(true);
    await db().update(application).set({ academicYearId: OLD_YEAR }).where(eq(application.id, rlc.id));
    expect((await twice()).some((x) => x.includes("duplicate"))).toBe(false);
  });
});

describe("integrity", () => {
  it("refuses, with a typed error, a grade the institution does not run, an inactive program and an unknown area", async () => {
    const refused = (over: Record<string, unknown>) => submitApplication(null, "public_form", form(over), null);
    expect(await refused({ institutionId: RZG, programId: JUNIOR, gradeId: grade3 })).toMatchObject({
      ok: false,
      error: { code: "unavailable", field: "gradeId" },
    });
    expect(await refused({ institutionId: RZG, programId: BUDS, gradeId: grade3 })).toMatchObject({ ok: false });
    expect(
      await refused({ institutionId: RZG, programId: BUDS, gradeId: kg1, areaId: crypto.randomUUID() }),
    ).toMatchObject({ ok: false, error: { field: "areaId" } });
    // the same name at the other institution is another area (ADR-048): refused, and not offered
    expect(await refused({ institutionId: RZG, programId: BUDS, gradeId: kg1, areaId: baniyas })).toMatchObject({
      ok: false,
      error: { field: "areaId" },
    });
    const offered = await admissionOptions({ institutionIds: [RZG] });
    expect(offered.areas.map((a) => a.id)).toContain(baniyasRzg);
    expect(offered.areas.map((a) => a.id)).not.toContain(baniyas);
    expect(offered.programs.map((p) => p.id)).toEqual([BUDS]);
    await db().update(program).set({ isActive: false }).where(eq(program.id, BUDS));
    try {
      expect(await refused({ institutionId: RZG, programId: BUDS, gradeId: kg1 })).toMatchObject({ ok: false });
    } finally {
      await db().update(program).set({ isActive: true }).where(eq(program.id, BUDS));
    }
  });
  it("refuses a photo that is not an image before anything is stored", async () => {
    const r = await submitApplication(
      null,
      "public_form",
      form({ institutionId: RZG, programId: BUDS, gradeId: kg1 }),
      Buffer.from("%PDF-1.7 not an image"),
    );
    expect(r).toMatchObject({ ok: false, error: { code: "not_an_image", field: "photo" } });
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
    const burst = await Promise.all(Array.from({ length: 30 }, () => rateLimit(RL, "203.0.113.7", 10, 600)));
    expect(burst.filter(Boolean)).toHaveLength(10);
    expect(await rateLimit(RL, "203.0.113.8", 10, 600)).toBe(true); // another caller is unaffected
  });
  it("opens a new window once the old one has expired", async () => {
    await rateLimit(RL, "203.0.113.9", 1, 600);
    expect(await rateLimit(RL, "203.0.113.9", 1, 600)).toBe(false);
    await db()
      .update(rateLimitTable)
      .set({ windowStart: sql`now() - interval '11 minutes'` })
      .where(like(rateLimitTable.key, `${RL}:%`));
    expect(await rateLimit(RL, "203.0.113.9", 1, 600)).toBe(true);
  });
  it("drops counters older than a day", async () => {
    await db()
      .insert(rateLimitTable)
      .values({ key: `${RL}:stale`, windowStart: sql`now() - interval '2 days'`, hits: 3 });
    await rateLimit(RL, "203.0.113.10", 10, 600);
    expect(
      await db()
        .select()
        .from(rateLimitTable)
        .where(eq(rateLimitTable.key, `${RL}:stale`)),
    ).toEqual([]);
  });
});

describe("the Submissions export follows the list (the owner, 9 and 12 Dec 2026)", () => {
  it("no status gives the Submitted rows only; a tab gives its own; a search gives every status", async () => {
    const seedOfficer = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb"; // Raiz Global only (supabase/seed.sql)
    const r = await submit({
      institutionId: RZG,
      programId: BUDS,
      gradeId: kg1,
      studentName: `${TAG} Rejected Child`,
    });
    await withActor(seedOfficer, "test", (tx) =>
      tx.update(application).set({ status: "rejected" }).where(eq(application.id, r.id)),
    );
    const started = new Date(Date.now() - 1000).toISOString(); // the exports below, not the officer's earlier ones
    vi.resetModules();
    vi.doMock("@/lib/auth", () => ({ getUser: async () => ({ ...officer(RZG), id: seedOfficer }) }));
    try {
      const { GET } = await import("@/app/api/submissions/export/route");
      const csv = async (qs: string) =>
        (await GET(new NextRequest(`http://localhost/api/submissions/export?${qs}`))).text();
      const plain = await csv("");
      expect(plain).toContain(`${TAG} Global Child`);
      expect(plain).not.toContain(`${TAG} Rejected Child`);
      expect(await csv("status=all")).toContain(`${TAG} Rejected Child`);
      expect(await csv("status=rejected")).not.toContain(`${TAG} Global Child`);
      for (const tab of ["submitted", "rejected"]) {
        const found = await csv(`status=${tab}&q=${TAG}`);
        expect(found).toContain(`${TAG} Global Child`);
        expect(found).toContain(`${TAG} Rejected Child`);
      }
    } finally {
      vi.doUnmock("@/lib/auth");
      await db().execute(sql`delete from export_log where actor_user_id = ${seedOfficer} and at >= ${started}`);
    }
  });
});
