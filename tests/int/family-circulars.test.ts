import "./setup";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { leftBalance } from "@/lib/db/collection";
import { db } from "@/lib/db/client";
import { familyTabs } from "@/lib/db/family/children";
import { familyHome } from "@/lib/db/family/home";
import { familyCirculars } from "@/lib/db/family/reads";
import { circular, circularAudience, enrolment, familyCircularRead, grade } from "@/lib/db/schema";
import { withActor } from "@/lib/db/with-actor";
import { SUPER } from "./books";
import { OFFICER, yearOf } from "./forms";
import { portal, type Child } from "./family-portal";

// Stage 4 task 7.4: the parent's circulars, and "New" until the family opens one.
const auth = vi.hoisted(() => ({ userId: null as string | null }));
vi.mock("@/lib/auth/supabase", () => ({
  supabaseServer: async () => ({
    auth: { getUser: async () => ({ data: { user: auth.userId ? { id: auth.userId } : null } }) },
  }),
  supabaseAdmin: () => ({}),
}));
vi.mock("@/lib/documents/read", async (real) => ({
  ...(await real<typeof import("@/lib/documents/read")>()),
  signedUrl: async (bucket: string, path: string | null) => path && `https://files.test/${bucket}/${path}`,
}));
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));
vi.mock("next/navigation", () => ({
  redirect: (to: string) => {
    throw new Error(`redirect:${to}`);
  },
}));
const { readFamilyCircularAction } = await import("@/lib/actions/family");
const files = await import("@/app/api/family/files/[kind]/[id]/route");

const TAG = `s4circ-${Date.now()}`;
const p = portal(TAG);
let aisha: Child; // Raiz Learning Centre
let zayd: Child; // Raiz Global
let other: Child; // another family, another grade
let left: Child; // the only child of a family, gone and owing
let login: string;
const posted: Record<string, string> = {};

async function post(name: string, child: Child, over: Partial<typeof circular.$inferInsert> = {}, gradeId?: string) {
  const at = child.at;
  await withActor(SUPER, "test", async (tx) => {
    const [c] = await tx
      .insert(circular)
      .values({
        institutionId: at,
        academicYearId: yearOf(at),
        readers: "parents",
        sender: "academic",
        title: `${TAG} ${name}`,
        text: "Fictional",
        postedBy: OFFICER,
        ...over,
      }) // prettier-ignore
      .returning({ id: circular.id });
    posted[name] = c!.id;
    if (gradeId)
      await tx.insert(circularAudience).values({ circularId: c!.id, institutionId: at, academicYearId: yearOf(at), gradeId }); // prettier-ignore
  });
}

beforeAll(async () => {
  const email = `circ.${TAG}@example.com`.toLowerCase();
  aisha = await p.admit(email, { studentName: `Aisha ${TAG}` });
  zayd = await p.atGlobal(email, { studentName: `Zayd ${TAG}` });
  other = await p.admit(`else.${TAG}@example.com`.toLowerCase());
  left = await p.admit(`gone.${TAG}@example.com`.toLowerCase());
  login = await p.signIn(aisha.familyId);
  const [theirs] = await db().select({ id: grade.id }).from(grade).where(eq(grade.name, "GRADE-9"));
  const [own] = await db().select().from(enrolment).where(eq(enrolment.id, aisha.enrolmentId));
  expect(own!.gradeId).not.toBe(theirs!.id);
  await post("whole", aisha, {
    fileName: "a.pdf",
    path: `${aisha.at}/${crypto.randomUUID()}.pdf`,
    sender: "management",
  });
  await post("grade", aisha, {}, own!.gradeId);
  await post("other grade", aisha, {}, theirs!.id);
  await post("global", zayd);
  await post("withdrawn", aisha, { withdrawnAt: new Date(), withdrawnBy: OFFICER });
  await post("teachers", aisha, { readers: "teachers" });
}, 60_000);
afterAll(async () => await p.cleanup());
beforeEach(() => void (auth.userId = login));

const mine = async (child: Child) =>
  (await familyCirculars(child)).filter((c) => c.title.startsWith(TAG)).map((c) => ({ ...c, title: c.title.slice(TAG.length + 1) })); // prettier-ignore

describe("the list", () => {
  it("holds the live circulars for the family's grades, each with its children", async () => {
    const got = await mine(aisha);
    expect(got.map((c) => c.title).sort()).toEqual(["global", "grade", "whole"]);
    expect(got.find((c) => c.title === "whole")).toMatchObject({ for: "Aisha", sender: "management", fresh: true });
    expect(got.find((c) => c.title === "global")).toMatchObject({ for: "Zayd", studentIds: [zayd.studentId] });
    expect((await mine(other)).map((c) => c.title)).not.toContain("global");
  });

  it("is New until the family opens it, on the list and on Home", async () => {
    const fresh = async () => (await mine(aisha)).filter((c) => c.fresh).map((c) => c.title);
    expect(await readFamilyCircularAction(posted.grade!)).toEqual({ ok: true });
    expect(await readFamilyCircularAction(posted.grade!)).toEqual({ ok: true }); // opened twice is opened once
    expect((await fresh()).sort()).toEqual(["global", "whole"]);
    const home = await familyHome({ familyId: aisha.familyId, name: null });
    expect(home.circulars.find((c) => c.id === posted.grade)?.fresh).toBe(false);
    expect(home.circulars.find((c) => c.id === posted.whole)?.fresh).toBe(true);
    // another family's mark is its own
    expect((await mine(other)).find((c) => c.title === "grade")?.fresh ?? true).toBe(true);
  });

  it("marks nothing for one that is not the family's to read", async () => {
    const marks = () => db().select().from(familyCircularRead).where(eq(familyCircularRead.familyId, aisha.familyId));
    const before = await marks();
    for (const id of [posted["other grade"]!, posted.withdrawn!, posted.teachers!, crypto.randomUUID(), "nonsense"])
      expect(await readFamilyCircularAction(id)).toMatchObject({ error: { code: "not_found" } });
    auth.userId = await p.signIn(other.familyId);
    expect(await readFamilyCircularAction(posted.global!)).toMatchObject({ error: { code: "not_found" } });
    expect(await marks()).toEqual(before);
    for (const session of [null, OFFICER]) {
      auth.userId = session;
      await expect(readFamilyCircularAction(posted.whole!)).rejects.toThrow("redirect:/family/sign-in");
    }
  });

  it("stops for a child who has left, and its file for another grade is not there", async () => {
    await p.withdraw(left, "2026-12-01"); // before any of these was posted
    expect(await mine(left)).toEqual([]);
    const get = (id: string) =>
      files.GET(new Request("http://localhost"), { params: Promise.resolve({ kind: "circular", id }) });
    expect((await get(posted.whole!)).status).toBe(307);
    expect((await get(posted["other grade"]!)).status).toBe(404);
  });

  it("keeps what was posted up to the day a child left, for their own family, while the login is open", async () => {
    const gone = await p.admit(`debt.${TAG}@example.com`.toLowerCase());
    const user = await p.signIn(gone.familyId);
    const on = (day: string) => ({ postedAt: new Date(`${day}T12:00:00+04:00`), fileName: "c.pdf", path: `${gone.at}/${crypto.randomUUID()}.pdf` }); // prettier-ignore
    await post("before", gone, on("2027-09-30"));
    await post("on", gone, on("2027-10-01"));
    await post("after", gone, on("2027-10-02"));
    await p.withdraw(gone, "2027-10-01");
    const family = { familyId: gone.familyId };
    const titles = async () =>
      (await familyCirculars(family, "2027-11-01"))
        .flatMap((c) => (c.title.startsWith(TAG) ? [c.title.slice(TAG.length + 1)] : []))
        .filter((title) => ["before", "on", "after"].includes(title));
    expect(await titles()).toEqual(["on", "before"]);
    expect((await familyHome({ ...family, name: null }, "2027-11-01")).circulars.map((c) => c.id)).toContain(posted.on);
    // and the child can still be picked on the list's filter, though Leave and Transport have no tab for them
    const tabs = (await familyTabs(family, undefined, "2027-11-01"))!;
    expect([tabs.children.map((c) => c.studentId), tabs.tabs]).toEqual([[gone.studentId], []]);

    vi.useFakeTimers({ toFake: ["Date"], now: new Date("2027-11-01T08:00:00+04:00") });
    try {
      auth.userId = user;
      const get = (id: string) =>
        files.GET(new Request("http://localhost"), { params: Promise.resolve({ kind: "circular", id }) });
      expect((await get(posted.on!)).status).toBe(307);
      expect((await get(posted.after!)).status).toBe(404);
      expect(await readFamilyCircularAction(posted.before!)).toEqual({ ok: true });
      // a family with nobody at that institution never
      const elsewhere = await p.atGlobal(`far.${TAG}@example.com`.toLowerCase());
      auth.userId = await p.signIn(elsewhere.familyId);
      expect((await get(posted.on!)).status).toBe(404);
      expect((await mine(elsewhere)).map((c) => c.title)).not.toContain("on");
    } finally {
      vi.useRealTimers();
    }
    // paid up: nothing keeps the child, and the closed login reads nothing
    await p.pay(gone, await leftBalance(gone.enrolmentId));
    expect(await familyCirculars(family, "2027-11-01")).toEqual([]);
  });
});
