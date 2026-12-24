import "./setup";
import { and, eq, inArray, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { db, type Tx } from "@/lib/db/client";
import {
  application,
  changeLog,
  discount,
  emailSend,
  enrolment,
  feePlan,
  feePlanLine,
  reRegistration,
  student,
} from "@/lib/db/schema";
import { useTransport } from "@/lib/email/mailer";
import { feesInput } from "@/lib/validators/fees";
import { approveApplication } from "@/lib/workflows/approve";
import { saveFees, saveOfficerDiscount } from "@/lib/workflows/fees";
import { sendEmail } from "@/lib/workflows/email";
import { purgeRejected, retentionCutoff } from "@/lib/workflows/retention";
import { rejectApplication } from "@/lib/workflows/review";
import { code, fixtures, OFFICER, OLD_YEAR, RLC, row, view, YEAR } from "./forms";

// Retention (requirements §6 Q10, Q20; docs/plans/M9.md § M9b task 4): rejected forms go 12 months after rejection,
// with their photo, their documents (ADR-038), their fee plan and every audit copy; nothing else does.
// Storage as a map, as in the other integration tests (CI has no real service key).
const { storage, removeCalls } = vi.hoisted(() => ({
  storage: new Map<string, Buffer>(),
  removeCalls: [] as number[],
}));
vi.mock("@/lib/auth/supabase", async (real) => ({
  ...(await real<typeof import("@/lib/auth/supabase")>()),
  supabaseAdmin: () => ({
    storage: {
      from: (bucket: string) => ({
        remove: async (paths: string[]) => {
          removeCalls.push(paths.length);
          paths.forEach((p) => storage.delete(`${bucket}/${p}`));
          return { error: null };
        },
      }),
    },
  }),
}));

const f = fixtures("Retention");
// now, so forms other tests rejected today are recent and stay
const NOW = new Date();
const monthsBefore = (n: number) => {
  const d = new Date(NOW);
  d.setUTCMonth(d.getUTCMonth() - n);
  return d;
};

let old: string; // rejected 13 months before NOW, with a photo, a fee plan, its lines and a discount
let recent: string; // rejected 11 months before NOW, with a photo
let open: string; // submitted two years before NOW, never decided
let oldPlan: string;
let oldLines: string[];
let oldDiscounts: string[];
let oldMails: string[]; // the rejection's mail to the father (the owner's changes of 8 Dec 2026, PR 5)

async function withPhoto(id: string) {
  const path = `applications/${id}/photo.jpg`;
  storage.set(`photos/${path}`, Buffer.from("fictional jpeg"));
  await db().update(application).set({ photoPath: path }).where(eq(application.id, id));
  return path;
}
const photoExists = async (path: string) => storage.has(`photos/${path}`);
/** Two of the four documents, as a parent who sent the Emirates ID and the passport. */
async function withDocuments(id: string) {
  const paths = [`applications/${id}/emiratesId-0a1b2c3d4e5f.pdf`, `applications/${id}/passport-0a1b2c3d4e5f.pdf`];
  for (const p of paths) storage.set(`documents/${p}`, Buffer.from("%PDF-fictional"));
  await db()
    .update(application)
    .set({ emiratesIdDocPath: paths[0], passportDocPath: paths[1] })
    .where(eq(application.id, id));
  return paths;
}
const documentExists = (path: string) => storage.has(`documents/${path}`);
const copies = async (table: string, ids: string[]) =>
  ids.length
    ? (
        await db()
          .select({ n: sql<number>`count(*)::int` })
          .from(changeLog)
          .where(and(eq(changeLog.tableName, table), inArray(changeLog.rowId, ids)))
      )[0].n
    : 0;
const copiesOfPlan = async (planId: string) =>
  (
    await db()
      .select({ n: sql<number>`count(*)::int` })
      .from(changeLog)
      .where(
        and(
          inArray(changeLog.tableName, ["fee_plan_line", "discount"]),
          sql`coalesce(${changeLog.new} ->> 'fee_plan_id', ${changeLog.old} ->> 'fee_plan_id') = ${planId}`,
        ),
      )
  )[0].n;
const mailsOf = async (id: string) =>
  (await db().select({ id: emailSend.id }).from(emailSend).where(eq(emailSend.applicationId, id))).map((r) => r.id);
const decidedAt = (id: string, at: Date) =>
  db().update(application).set({ decidedAt: at }).where(eq(application.id, id));

beforeAll(async () => {
  useTransport({ sendMail: async () => {} }); // the mails go nowhere; their rows are what the purge must reach
  old = await f.submit({ fatherEmail: "father.retention@example.com" });
  await f.confirm(old);
  // a discount removed before the rejection: its audit copies must go too
  const discountOf = async (name: string | null, percent: number, flat: number) => {
    const version = (await view(old)).plan?.version ?? 0;
    return code(await saveOfficerDiscount(OFFICER, old, { version, name, percent, flat }));
  };
  expect(await discountOf("Removed (Fictional Family)", 3, 0)).toBe("ok");
  expect(await discountOf(null, 0, 0)).toBe("ok");
  expect(await discountOf("Staff child", 5, 100)).toBe("ok");
  // one changed line, so the plan has lines of its own
  const v = await view(old);
  const shown = Object.fromEntries(v.lines.map((l) => [l.key, String(l.amount)]));
  const line = v.lines.find((l) => l.key !== "tuition")!;
  const amount = { ...shown, [line.key]: String(line.amount + 50) };
  const version = String(v.plan?.version ?? 0);
  expect(code(await saveFees(OFFICER, old, feesInput.parse({ version, amount, shown })))).toBe("ok");
  await withPhoto(old);
  await withDocuments(old);
  expect(code(await rejectApplication(OFFICER, old, { reason: "Test" }))).toBe("ok");
  expect(await sendEmail({ kind: "rejected", applicationId: old }, { id: OFFICER })).toMatchObject({ state: "sent" });
  oldMails = await mailsOf(old);
  await decidedAt(old, monthsBefore(13));
  oldPlan = (await row(old)).feePlanId!;
  oldLines = (
    await db().select({ id: feePlanLine.id }).from(feePlanLine).where(eq(feePlanLine.feePlanId, oldPlan))
  ).map((r) => r.id);
  oldDiscounts = (await db().select({ id: discount.id }).from(discount).where(eq(discount.feePlanId, oldPlan))).map(
    (r) => r.id,
  );

  recent = await f.submit({ fatherEmail: "father.retention@example.com" });
  await withPhoto(recent);
  await withDocuments(recent);
  expect(code(await rejectApplication(OFFICER, recent, { reason: "Test" }))).toBe("ok");
  await sendEmail({ kind: "rejected", applicationId: recent }, { id: OFFICER });
  useTransport(null);
  await decidedAt(recent, monthsBefore(11));

  open = await f.submit();
  await db()
    .update(application)
    .set({ submittedAt: monthsBefore(24) })
    .where(eq(application.id, open));
}, 30_000);
afterAll(() => f.cleanup());

describe("purgeRejected", () => {
  it("the cutoff is 12 calendar months back", () => {
    expect(retentionCutoff(new Date("2028-06-01T00:00:00Z")).toISOString()).toBe("2027-06-01T00:00:00.000Z");
  });

  it("purges only rejections older than 12 months, with photo, documents, fee plan and every audit copy", async () => {
    expect(oldLines.length).toBeGreaterThan(0);
    expect(oldDiscounts.length).toBeGreaterThan(0);
    expect(await copies("application", [old])).toBeGreaterThan(0);
    expect(oldMails).toHaveLength(1);
    expect(await copies("email_send", oldMails)).toBe(1);
    const recentMails = await mailsOf(recent);
    // the removed discount's insert and delete, the current lines and discount
    expect(await copiesOfPlan(oldPlan)).toBeGreaterThan(oldLines.length + oldDiscounts.length);
    const before = { recent: await copies("application", [recent]), open: await copies("application", [open]) };
    const others =
      (
        await db()
          .select({ n: sql<number>`count(*)::int` })
          .from(application)
      )[0].n - 1;

    const r = await purgeRejected(NOW);
    expect(r.purged).toBe(1);
    expect(r.photos).toBe(1);
    expect(r.documents).toBe(2);

    expect(await row(old)).toBeUndefined();
    expect(await db().select().from(feePlan).where(eq(feePlan.id, oldPlan))).toEqual([]);
    expect(await db().select().from(feePlanLine).where(inArray(feePlanLine.id, oldLines))).toEqual([]);
    expect(await copies("application", [old])).toBe(0);
    expect(await copies("fee_plan", [oldPlan])).toBe(0);
    expect(await copies("fee_plan_line", oldLines)).toBe(0);
    expect(await copies("discount", oldDiscounts)).toBe(0);
    expect(await copiesOfPlan(oldPlan)).toBe(0);
    // its mails and their audit copies went with it (the delete's own copy too)
    expect(await db().select().from(emailSend).where(inArray(emailSend.id, oldMails))).toEqual([]);
    expect(await copies("email_send", oldMails)).toBe(0);
    expect(await photoExists(`applications/${old}/photo.jpg`)).toBe(false);
    expect([...storage.keys()].some((k) => k.startsWith(`documents/applications/${old}/`))).toBe(false);

    // the recent rejection and the old open form stay, with their photo and their audit trail
    expect((await row(recent)).status).toBe("rejected");
    expect((await row(open)).status).toBe("submitted");
    expect(await photoExists(`applications/${recent}/photo.jpg`)).toBe(true);
    expect(documentExists(`applications/${recent}/passport-0a1b2c3d4e5f.pdf`)).toBe(true);
    expect(await copies("application", [recent])).toBe(before.recent);
    expect(recentMails).toHaveLength(1);
    expect(await mailsOf(recent)).toEqual(recentMails);
    expect(await copies("email_send", recentMails)).toBe(1);
    expect(await copies("application", [open])).toBe(before.open);
    expect(
      (
        await db()
          .select({ n: sql<number>`count(*)::int` })
          .from(application)
      )[0].n,
    ).toBe(others);
  });

  it("a second run finds nothing", async () => {
    expect(await purgeRejected(NOW)).toEqual({ purged: 0, photos: 0, documents: 0 });
  });

  it("works through a backlog in batches, each removal within the storage limit", async () => {
    const backlog = [await f.submit(), await f.submit(), await f.submit()];
    for (const id of backlog) {
      await withPhoto(id);
      expect(code(await rejectApplication(OFFICER, id, { reason: "Test" }))).toBe("ok");
      await decidedAt(id, monthsBefore(14));
    }
    removeCalls.length = 0;
    expect(await purgeRejected(NOW, 2)).toEqual({ purged: 3, photos: 3, documents: 0 });
    expect(removeCalls).toEqual([2, 1]);
    for (const id of backlog) expect(await row(id)).toBeUndefined();
    expect((await row(recent)).status).toBe("rejected");
  });

  it("the audit log still refuses every other delete and every update", async () => {
    const [any] = await db().select({ id: changeLog.id }).from(changeLog).where(eq(changeLog.tableName, "institution"));
    await expect(db().delete(changeLog).where(eq(changeLog.id, any.id))).rejects.toThrow();
    // even inside a purge transaction, rows of other tables stay
    await expect(
      db().transaction(async (tx) => {
        await tx.execute(sql`select set_config('app.retention_purge', 'on', true)`);
        await tx.delete(changeLog).where(eq(changeLog.id, any.id));
      }),
    ).rejects.toThrow();
    await expect(
      db().transaction(async (tx) => {
        await tx.execute(sql`select set_config('app.retention_purge', 'on', true)`);
        await tx.update(changeLog).set({ reason: "x" }).where(eq(changeLog.tableName, "application"));
      }),
    ).rejects.toThrow();
  });

  // stage 5: the re-registration's row outlives the form it made
  it("purges a re-registration's rejected form and keeps its row without it", async () => {
    const answered = async (answer: "re_register" | "not_coming_back") => {
      const no = await f.elder(OLD_YEAR);
      const [s] = await db().select().from(student).where(eq(student.admissionNo, no));
      const [e] = await db().select().from(enrolment).where(eq(enrolment.studentId, s!.id));
      const id = await f.submit();
      expect(code(await rejectApplication(OFFICER, id, { reason: "Test" }))).toBe("ok");
      await decidedAt(id, monthsBefore(13));
      const [made] = await db()
        .insert(reRegistration)
        .values({
          studentId: s!.id,
          enrolmentId: e!.id,
          institutionId: RLC,
          academicYearId: YEAR,
          applicationId: id,
          answer,
          reason: answer === "not_coming_back" ? "Moving away" : null,
          ...(answer === "re_register" && { heldAddress: "Villa 40", changed: ["home"] }),
          answeredBy: OFFICER,
          answeredAt: new Date(),
        })
        .returning({ id: reRegistration.id });
      return { id, row: made!.id };
    };
    const rows = [await answered("not_coming_back"), await answered("re_register")];
    const ids = rows.map((r) => r.row);
    try {
      expect((await purgeRejected(NOW)).purged).toBe(2);
      for (const r of rows) expect(await row(r.id)).toBeUndefined();
      const kept = async (id: string) => (await db().select().from(reRegistration).where(eq(reRegistration.id, id)))[0];
      expect(await kept(ids[0]!)).toMatchObject({ applicationId: null, answer: "not_coming_back" });
      // the office rejected it: without its form there is no "Re-register" to keep
      expect(await kept(ids[1]!)).toMatchObject({
        applicationId: null,
        answer: null,
        answeredBy: null,
        heldAddress: null,
        changed: null,
      });
    } finally {
      await db().delete(reRegistration).where(inArray(reRegistration.id, ids));
    }
  });

  // DR-37: the purge's switch used to open every form's, plan's and mail's copies, whatever the form had become
  it("under the purge's own switch, what belongs to a form that is still there stays", async () => {
    const id = await f.submit({ fatherEmail: "father.retention@example.com" });
    useTransport({ sendMail: async () => {} });
    await sendEmail({ kind: "form_received", applicationId: id }, null);
    useTransport(null);
    await f.confirm(id);
    expect(code(await approveApplication(OFFICER, id))).toBe("ok");
    const planId = (await row(id)).feePlanId!;
    const [mail] = await mailsOf(id);
    const why = async (remove: (tx: Tx) => Promise<unknown>) => {
      try {
        await db().transaction(async (tx) => {
          await tx.execute(sql`select set_config('app.retention_purge', 'on', true)`);
          await remove(tx);
        });
        return "gone";
      } catch (e) {
        return (e as { cause?: { message?: string } }).cause?.message;
      }
    };
    const copy = (table: string, rowId: string) => (tx: Tx) =>
      tx.delete(changeLog).where(and(eq(changeLog.tableName, table), eq(changeLog.rowId, rowId)));
    expect(await copies("application", [id])).toBeGreaterThan(0);
    expect(await copiesOfPlan(planId)).toBeGreaterThan(0);
    for (const remove of [
      copy("application", id),
      copy("fee_plan", planId),
      copy("email_send", mail),
      (tx: Tx) =>
        tx
          .delete(changeLog)
          .where(and(eq(changeLog.tableName, "fee_plan_line"), sql`${changeLog.new} ->> 'fee_plan_id' = ${planId}`)),
    ])
      expect(await why(remove)).toBe("change_log is append-only");
    // and the mail of a form that became a student, unlike a rejected form's
    expect(await why((tx) => tx.delete(emailSend).where(eq(emailSend.id, mail)))).toContain("are kept");
  });
});
