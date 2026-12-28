import "./setup";
import { eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db/client";
import { familyBell } from "@/lib/db/family/bell";
import {
  circular,
  emailSend,
  familyBellRead,
  familyCircularRead,
  familyRequest,
  leaveRequest,
  reportCard,
  studentAbsence,
  studentRemark,
  transportRequest,
} from "@/lib/db/schema";
import { withActor } from "@/lib/db/with-actor";
import { readFamilyCircular } from "@/lib/workflows/family/reads";
import { SUPER } from "./books";
import { OFFICER, RLC, YEAR } from "./forms";
import { portal, type Child } from "./family-portal";

// Stage 4 task 8.1: the parent's bell. The session is a stand-in; the reads, the action and the database are real.
const auth = vi.hoisted(() => ({ userId: null as string | null }));
vi.mock("@/lib/auth/supabase", () => ({
  supabaseServer: async () => ({
    auth: { getUser: async () => ({ data: { user: auth.userId ? { id: auth.userId } : null } }) },
  }),
  supabaseAdmin: () => ({}),
}));
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));
vi.mock("next/navigation", () => ({
  redirect: (to: string) => {
    throw new Error(`redirect:${to}`);
  },
}));
const { openFamilyBellItemAction } = await import("@/lib/actions/family-bell");

const TAG = `s4bell-${Date.now()}`;
const p = portal(TAG);
const DAY = "2027-10-25";
const NOW = new Date(`${DAY}T10:00:00+04:00`);
const on = (day: string, time = "09:00") => new Date(`${day}T${time}:00+04:00`);
let aisha: Child;
let bilal: Child; // her brother, gone since September and owing
let other: Child; // another family's
let login: string;

const own = (child: Child) => ({ enrolmentId: child.enrolmentId, institutionId: RLC, academicYearId: YEAR });
const bell = (child = aisha, now = NOW) => familyBell({ familyId: child.familyId }, now);
const texts = async (child = aisha) => (await bell(child)).map((i) => i.text);

/** One of everything the bell tells, for this child, on these days. */
async function happen(child: Child) {
  const answer = (day: string) => ({ answeredBy: OFFICER, answeredAt: on(day) });
  await withActor(SUPER, "test", async (tx) => {
    await tx.insert(studentRemark).values([
      { ...own(child), kind: "appreciation", text: "Secret words", addedBy: OFFICER, addedAt: on("2027-10-19") },
      { ...own(child), kind: "remark", text: "Long ago", addedBy: OFFICER, addedAt: on("2027-08-01") },
      { ...own(child), kind: "remark", text: "Taken off", addedBy: OFFICER, addedAt: on("2027-10-19"), removedAt: on("2027-10-20"), removedBy: OFFICER }, // prettier-ignore
    ]);
    await tx.insert(reportCard).values({ ...own(child), term: 1, path: `${RLC}/${crypto.randomUUID()}.pdf`, fileName: "one.pdf", uploadedBy: OFFICER, uploadedAt: on("2027-10-02") }); // prettier-ignore
    const leave = { ...own(child), fromDate: "2027-10-04", toDate: "2027-10-04", reason: "Family", askedBy: OFFICER };
    await tx.insert(leaveRequest).values([
      { ...leave, outcome: "rejected", answerReason: "No", ...answer("2027-10-03") },
      { ...leave, outcome: "taken_back", ...answer("2027-10-03") },
    ]);
    await tx.insert(transportRequest).values({ ...own(child), kind: "stop", months: 1 << 8, askedBy: OFFICER, outcome: "accepted", ...answer("2027-10-12") }); // prettier-ignore
  });
}

const posted: string[] = [];
beforeAll(async () => {
  aisha = await p.admit(`bell.${TAG}@example.com`.toLowerCase(), { studentName: `Aisha ${TAG}` });
  bilal = await p.admit(`bell.${TAG}@example.com`.toLowerCase(), { studentName: `Bilal ${TAG}`, dob: "2016-06-06" });
  other = await p.admit(`else.${TAG}@example.com`.toLowerCase(), { studentName: `Omar ${TAG}` });
  await p.allocate(aisha, "Noor Example");
  await p.withdraw(bilal, "2027-09-30");
  login = await p.signIn(aisha.familyId);
  await happen(aisha);
  await happen(bilal);
  await withActor(SUPER, "test", async (tx) => {
    const [c] = await tx
      .insert(circular)
      .values({
        institutionId: RLC,
        academicYearId: YEAR,
        readers: "parents",
        sender: "academic",
        title: `${TAG} Sports day`,
        text: "Fictional",
        postedBy: OFFICER,
        postedAt: on("2027-10-24"),
      }) // prettier-ignore
      .returning({ id: circular.id });
    posted.push(c!.id);
    await tx.insert(studentAbsence).values({ ...own(aisha), day: DAY, recordedBy: OFFICER, recordedAt: on(DAY, "08:20") }); // prettier-ignore
    const asked = { familyId: aisha.familyId, ask: "Please", askedBy: OFFICER, answeredBy: OFFICER };
    await tx.insert(familyRequest).values([
      { ...asked, about: "contacts", outcome: "answered", answeredAt: on("2027-10-05") },
      { ...asked, about: "health", studentId: aisha.studentId, outcome: "declined", answerReason: "No", answeredAt: on("2027-10-06") }, // prettier-ignore
    ]);
    await tx.insert(emailSend).values(
      ["a", "b"].map((who) => ({ kind: "month_reminder" as const, familyId: aisha.familyId, month: "2027-09-01", toAddress: `${who}.${TAG}@example.com`, status: "sent" as const, sentAt: on("2027-09-28") })), // prettier-ignore
    );
  });
}, 60_000);
afterAll(async () => {
  await db().transaction(async (tx) => {
    await tx.execute(sql`set local session_replication_role = replica`);
    await tx.execute(
      sql`delete from transport_request where enrolment_id in (${aisha.enrolmentId}, ${bilal.enrolmentId})`,
    );
    await tx.delete(emailSend).where(eq(emailSend.familyId, aisha.familyId));
  });
  await p.cleanup();
});
beforeEach(async () => {
  auth.userId = login;
  await db().delete(familyBellRead).where(eq(familyBellRead.familyId, aisha.familyId));
});

describe("the parent's bell", () => {
  it("tells what is new, the newest first, and never what a remark says", async () => {
    const items = await bell();
    expect(items.map((i) => i.text).sort()).toEqual(
      [
        "Aisha was recorded away today",
        `New circular: ${TAG} Sports day`,
        "New appreciation for Aisha",
        "New appreciation for Bilal",
        "Your transport request for Aisha was accepted",
        "Your transport request for Bilal was accepted",
        "Your change of health details of Aisha was declined",
        "Your change of contact details was made",
        "Your leave request for Aisha was rejected",
        "Your leave request for Bilal was rejected",
        "Report card of Aisha, Term 1",
        "Report card of Bilal, Term 1",
        "Reminder: fees to pay by the end of September",
      ].sort(),
    );
    expect(items.map((i) => +i.at)).toEqual(items.map((i) => +i.at).sort((a, b) => b - a));
    expect(items[0]!.text).toBe("Aisha was recorded away today");
    expect(items.at(-1)!.text).toBe("Reminder: fees to pay by the end of September");
    expect(items.every((i) => i.fresh)).toBe(true);
    expect(JSON.stringify(items)).not.toContain("Secret words");
  });

  it("opens each on its page; a child who has left has no Leave or Transport to open", async () => {
    const href = Object.fromEntries((await bell()).map((i) => [i.text, i.href]));
    const hers = `/family/children/${aisha.enrolmentId}`;
    const his = `/family/children/${bilal.enrolmentId}`;
    expect(href).toMatchObject({
      "Aisha was recorded away today": `/family/leave?child=${aisha.enrolmentId}`,
      [`New circular: ${TAG} Sports day`]: `/family/circulars/${posted[0]}`,
      "New appreciation for Aisha": hers,
      "Report card of Bilal, Term 1": his,
      "Your leave request for Aisha was rejected": `/family/leave?child=${aisha.enrolmentId}`,
      "Your leave request for Bilal was rejected": his,
      "Your transport request for Aisha was accepted": `/family/transport?child=${aisha.enrolmentId}`,
      "Your transport request for Bilal was accepted": his,
      "Your change of health details of Aisha was declined": hers,
      "Reminder: fees to pay by the end of September": "/family/fees",
    });
  });

  it("opens an answer about contacts on a child at school, though one who left comes first by name", async () => {
    const email = `gone.first.${TAG}@example.com`.toLowerCase();
    const abe = await p.admit(email, { studentName: `Abe ${TAG}` });
    const zed = await p.admit(email, { studentName: `Zed ${TAG}`, dob: "2016-06-06" });
    await p.withdraw(abe, "2027-09-30");
    const answered = { outcome: "answered" as const, answeredBy: OFFICER, answeredAt: on("2027-10-05") };
    await withActor(
      SUPER,
      "test",
      (tx) =>
      tx.insert(familyRequest).values({ familyId: zed.familyId, about: "contacts", ask: "Please", askedBy: OFFICER, ...answered }), // prettier-ignore
    );
    const item = (await bell(zed)).find((i) => i.text === "Your change of contact details was made")!;
    expect(item.href).toBe(`/family/children/${zed.enrolmentId}`);
  });

  it("looks 60 days back and shows 30 at most", async () => {
    expect(await texts()).not.toContain("New remark for Aisha");
    // two months on, only nothing is left
    expect(await bell(aisha, on("2028-01-15"))).toEqual([]);
    await withActor(
      SUPER,
      "test",
      (tx) =>
      tx.insert(studentRemark).values(Array.from({ length: 30 }, () => ({ ...own(aisha), kind: "remark" as const, text: "Many", addedBy: OFFICER, addedAt: on("2027-10-23") }))), // prettier-ignore
    );
    expect(await bell()).toHaveLength(30);
    await db().transaction(async (tx) => {
      await tx.execute(sql`set local session_replication_role = replica`);
      await tx.execute(sql`delete from student_remark where text = 'Many'`);
    });
  });

  it("is another family's own", async () => {
    expect(await bell(other)).toEqual([expect.objectContaining({ text: `New circular: ${TAG} Sports day` })]);
  });

  it("says nothing of today's absence once leave was asked for it", async () => {
    const r = await withActor(SUPER, "test", (tx) =>
      tx
        .insert(leaveRequest)
        .values({ ...own(aisha), fromDate: DAY, toDate: DAY, reason: "Ill", askedBy: OFFICER })
        .returning({ id: leaveRequest.id }),
    );
    expect(await texts()).not.toContain("Aisha was recorded away today");
    await db().transaction(async (tx) => {
      await tx.execute(sql`set local session_replication_role = replica`);
      await tx.delete(leaveRequest).where(eq(leaveRequest.id, r[0]!.id));
    });
  });

  it("reads an item and everything older once it is opened", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(NOW);
    try {
      const items = await bell();
      const item = items.find((i) => i.text === "New appreciation for Aisha")!;
      await expect(openFamilyBellItemAction(item.key)).rejects.toThrow(`redirect:${item.href}`);
      const after = await bell();
      expect(after.filter((i) => i.fresh).map((i) => i.text)).toEqual(
        items.filter((i) => i.at > item.at).map((i) => i.text),
      );
      // an older one opened later unreads nothing
      await expect(openFamilyBellItemAction(items.at(-1)!.key)).rejects.toThrow("redirect:/family/fees");
      expect((await bell()).filter((i) => i.fresh)).toHaveLength(after.filter((i) => i.fresh).length);
    } finally {
      vi.useRealTimers();
    }
  });

  it("stops counting a circular opened from Home or Circulars, and nothing else", async () => {
    const before = await bell();
    await readFamilyCircular(login, aisha.familyId, posted[0]!);
    const after = await bell();
    expect(after.map((i) => i.key)).toEqual(before.map((i) => i.key)); // it stays in the list, as read
    expect(after.filter((i) => !i.fresh).map((i) => i.key)).toEqual([`circular:${posted[0]}`]);
    await db().delete(familyCircularRead).where(eq(familyCircularRead.familyId, aisha.familyId));
  });

  it("opens nothing for another family's key or a made-up one, and nobody without a family's login", async () => {
    const [mine] = await bell();
    auth.userId = await p.signIn(other.familyId);
    for (const key of [mine!.key === `circular:${posted[0]}` ? "away:x" : mine!.key, "nonsense", ""])
      await expect(openFamilyBellItemAction(key)).resolves.toBeUndefined();
    expect(await db().select().from(familyBellRead).where(eq(familyBellRead.familyId, other.familyId))).toEqual([]);
    for (const session of [null, OFFICER]) {
      auth.userId = session;
      await expect(openFamilyBellItemAction(mine!.key)).rejects.toThrow("redirect:/family/sign-in");
    }
  });
});
