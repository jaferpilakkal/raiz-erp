import "./setup";
import { and, eq, inArray, sql } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db/client";
import { familyLeave } from "@/lib/db/family/absences";
import { familyTabs, familyYear } from "@/lib/db/family/children";
import { holiday, leaveRequest, studentAbsence } from "@/lib/db/schema";
import { withActor } from "@/lib/db/with-actor";
import { SUPER } from "./books";
import { code, OFFICER, RLC, YEAR } from "./forms";
import { portal, type Child } from "./family-portal";

// Stage 4 task 7.1: the parent's Leave. The session and storage are stand-ins; the action, the workflow and the database
// are real.
const auth = vi.hoisted(() => ({ userId: null as string | null }));
const kept = vi.hoisted(() => new Map<string, Buffer>());
vi.mock("@/lib/auth/supabase", () => ({
  supabaseServer: async () => ({
    auth: { getUser: async () => ({ data: { user: auth.userId ? { id: auth.userId } : null } }) },
  }),
  supabaseAdmin: () => ({
    storage: {
      from: (bucket: string) => ({
        upload: async (path: string, bytes: Buffer) => (kept.set(`${bucket}/${path}`, bytes), { error: null }),
        remove: async (paths: string[]) => (paths.forEach((p) => kept.delete(`${bucket}/${p}`)), { error: null }),
      }),
    },
  }),
}));
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));
vi.mock("next/navigation", () => ({
  redirect: (to: string) => {
    throw new Error(`redirect:${to}`);
  },
}));
const { askLeaveAction, takeBackLeaveAction } = await import("@/lib/actions/family");

const TAG = `s4leave-${Date.now()}`;
const p = portal(TAG);
const DAY = "2027-10-25"; // a Monday
let aisha: Child;
let other: Child; // another family's
let left: Child; // Aisha's brother, gone
let unplaced: Child; // Aisha's sister, admitted with no class yet
let login: string;
const HOLIDAY = `${TAG} holiday`;

beforeAll(async () => {
  aisha = await p.admit(`leave.${TAG}@example.com`.toLowerCase());
  left = await p.admit(`leave.${TAG}@example.com`.toLowerCase(), { dob: "2016-06-06" });
  unplaced = await p.admit(`leave.${TAG}@example.com`.toLowerCase(), { dob: "2017-07-07" });
  other = await p.admit(`else.${TAG}@example.com`.toLowerCase());
  await p.allocate(aisha, "Noor Example");
  await p.allocate(left, "Tariq Example");
  await p.allocate(other, "Mona Example");
  await p.withdraw(left, "2026-12-01");
  await p.pay(left, 0);
  login = await p.signIn(aisha.familyId);
  await withActor(SUPER, "test", async (tx) => {
    await tx.insert(holiday).values({ institutionId: RLC, name: HOLIDAY, fromDate: "2027-11-09", toDate: "2027-11-09" }); // prettier-ignore
    await tx.insert(holiday).values({ institutionId: RLC, name: HOLIDAY, fromDate: "2027-10-20", toDate: "2027-10-20" }); // prettier-ignore
    const own = { enrolmentId: aisha.enrolmentId, institutionId: RLC, academicYearId: YEAR, recordedBy: OFFICER };
    await tx.insert(studentAbsence).values([
      { ...own, day: "2027-10-06", recordedBy: OFFICER },
      { ...own, day: "2027-09-14", halfDay: true, reason: "Fever" },
      { ...own, day: "2027-10-20" }, // a holiday never counts
    ]);
  });
}, 60_000);
afterAll(async () => {
  await db().transaction(async (tx) => {
    await tx.execute(sql`set local session_replication_role = replica`); // holidays are never deleted
    await tx.execute(sql`delete from holiday where name = ${HOLIDAY}`);
  });
  await p.cleanup();
});
beforeEach(() => void (auth.userId = login));

const ask = (enrolmentId: string, over: Record<string, string | File> = {}) => {
  const form = new FormData();
  const fields = {
    enrolmentId,
    length: "days",
    from: "2027-11-08",
    to: "2027-11-10",
    reason: "Family travel",
    ...over,
  };
  for (const [k, v] of Object.entries(fields)) form.set(k, v);
  return askLeaveAction(undefined, form);
};
const page = async (child: Child) => familyLeave((await familyYear(child, child.enrolmentId, DAY))!, DAY);
const rows = (child: Child) => db().select().from(leaveRequest).where(eq(leaveRequest.enrolmentId, child.enrolmentId));

describe("asking for leave", () => {
  it("counts neither weekends nor the institution's holidays, shows the request and takes it back", async () => {
    // Monday to Wednesday with the holiday on the Tuesday: two school days
    expect(code(await ask(aisha.enrolmentId))).toBe("ok");
    let got = await page(aisha);
    expect(got.requests).toMatchObject([{ from: "2027-11-08", days: 2, outcome: null, reason: "Family travel" }]);
    expect(got.canAsk).toBe(true);
    expect(code(await takeBackLeaveAction(aisha.enrolmentId, got.requests[0]!.id))).toBe("ok");
    got = await page(aisha);
    expect(got.requests).toMatchObject([{ outcome: "taken_back" }]);
    expect(code(await takeBackLeaveAction(aisha.enrolmentId, got.requests[0]!.id))).toBe("ended");
  });

  it("takes days that have passed, half a day and a doctor's note", async () => {
    const note = new File([Buffer.from([0x25, 0x50])], "note.txt");
    expect(await ask(aisha.enrolmentId, { file: note })).toMatchObject({ error: { code: "not_a_document" } });
    const pdf = await (await import("pdf-lib")).PDFDocument.create();
    pdf.addPage();
    const sick = new File([Buffer.from(await pdf.save())], "sick.pdf");
    expect(
      code(await ask(aisha.enrolmentId, { length: "half", from: "2027-04-05", to: "", reason: "Fever", file: sick })),
    ).toBe("ok");
    expect((await page(aisha)).requests[0]).toMatchObject({ from: "2027-04-05", to: "2027-04-05", days: 0.5 });
    const [stored] = (await rows(aisha)).filter((r) => r.fileName === "sick.pdf");
    expect(kept.has(`teachers/${stored!.path}`)).toBe(true);
  });

  it("says what is wrong", async () => {
    expect(await ask(aisha.enrolmentId, { reason: " " })).toMatchObject({ error: { message: "Reason is required" } });
    expect(await ask(aisha.enrolmentId, { from: "2027-11-06", to: "2027-11-07" })).toMatchObject({
      error: { code: "no_school_day" },
    });
  });

  it("shows the days away as the school counts them", async () => {
    const got = await page(aisha);
    expect(got.figures).toEqual({ away: 1.5, approved: 0, without: 1.5 });
    expect(got.days.map((a) => [a.day, a.half, a.reason])).toEqual([
      ["2027-10-06", false, null],
      ["2027-09-14", true, "Fever"],
    ]);
  });
});

describe("what is refused", () => {
  it("another family's child and request, and a child who has left", async () => {
    auth.userId = await p.signIn(other.familyId);
    expect(code(await ask(other.enrolmentId))).toBe("ok");
    const [theirs] = await rows(other);
    auth.userId = login;
    for (const id of [other.enrolmentId, crypto.randomUUID(), "nonsense"]) {
      expect(await ask(id)).toMatchObject({ error: { code: "not_found" } });
      expect(await takeBackLeaveAction(id, theirs!.id)).toMatchObject({ error: { code: "not_found" } });
      expect(await familyTabs(aisha, id)).toBeNull();
    }
    // their request under our own child, and no id at all
    expect(await takeBackLeaveAction(aisha.enrolmentId, theirs!.id)).toMatchObject({ error: { code: "not_found" } });
    expect(await takeBackLeaveAction(aisha.enrolmentId, "nonsense")).toMatchObject({ error: { code: "not_found" } });
    expect((await rows(other))[0]!.outcome).toBeNull();

    // gone: no tab, no page, nothing asked
    const { tabs } = (await familyTabs(aisha, undefined))!;
    // two children of one first name: each tab has the whole name
    expect(tabs.map((t) => t.label)).toEqual(tabs.map((t) => t.name));
    // the window's Child list offers those with a class alone
    expect(Object.fromEntries(tabs.map((t) => [t.enrolmentId, t.enrolled]))).toEqual({
      [aisha.enrolmentId]: true,
      [unplaced.enrolmentId]: false,
    });
    expect(await familyTabs(aisha, left.enrolmentId)).toBeNull();
    expect(await ask(left.enrolmentId)).toMatchObject({ ok: false });
    const made = await db()
      .select()
      .from(leaveRequest)
      .where(and(inArray(leaveRequest.enrolmentId, [left.enrolmentId])));
    expect(made).toEqual([]);
  });

  it("a session that is no family's", async () => {
    auth.userId = null;
    await expect(ask(aisha.enrolmentId)).rejects.toThrow("redirect:/family/sign-in");
    await expect(takeBackLeaveAction(aisha.enrolmentId, crypto.randomUUID())).rejects.toThrow("redirect:");
    // a member of staff has a session, but no family's login
    auth.userId = OFFICER;
    await expect(ask(aisha.enrolmentId)).rejects.toThrow("redirect:/family/sign-in");
  });
});
