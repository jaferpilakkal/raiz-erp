import "./setup";
import { rolesFor } from "./users";
import type { Role } from "@/lib/authz";
import { and, eq, gt, inArray, max, notInArray, sql } from "drizzle-orm";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { SessionUser } from "@/lib/auth";
import { db } from "@/lib/db/client";
import { academicYear, changeLog, institution, unlockEvent } from "@/lib/db/schema";
import { withActor } from "@/lib/db/with-actor";
import type { ReceiptSettingsInput } from "@/lib/validators/masters";
import { saveInstitution, saveReceiptSettings } from "@/lib/workflows/masters";
import { cleanBooks } from "./books";
import { code, OFFICER, RLC, RZG, YEAR, YEARS } from "./forms";

// The real server actions, with only the session stubbed: what a crafted request would reach.
const session = vi.hoisted(() => ({ user: null as unknown }));
vi.mock("@/lib/auth", () => ({ requireUser: async () => session.user }));
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));
const { saveReceiptSettingsAction } = await import("@/lib/actions/masters");
const { unlockAction } = await import("@/lib/actions/unlock");
const as = (id: string, role: Role, ...institutionIds: string[]) => {
  session.user = {
    id,
    ...rolesFor(role, institutionIds),
    isActive: true,
    institutionIds,
    fullName: "Test",
    email: null,
    employmentId: null,
  } satisfies SessionUser;
};
const formOf = (fields: Record<string, unknown>) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(fields)) if (k !== "institutionId") f.append(k, String(v));
  return f;
};

// Screen 10's Receipts box (plan M10, task 4). Fictional TRN and the standard example IBAN only.
const ADMIN = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const SETTINGS = ["receiptNoFormat", "creditNoteFormat"] as const;
type Row = typeof institution.$inferSelect;
let original: Map<string, Row>;
const firstNumbers = () =>
  db().select().from(academicYear).where(inArray(academicYear.id, YEARS)).orderBy(academicYear.institutionId);
let starts: Awaited<ReturnType<typeof firstNumbers>>;
let earlierUnlocks: string[];
const made: string[] = [];

const read = async (id: string) => (await db().select().from(institution).where(eq(institution.id, id)))[0];
/** What the form posts; the first numbers go with the year they are of, as `year.…`. */
const settings = (id: string, over: Partial<ReceiptSettingsInput> = {}) => {
  const r = original.get(id)!;
  return {
    institutionId: id,
    receiptNoFormat: r.receiptNoFormat,
    creditNoteFormat: r.creditNoteFormat,
    ...over,
  };
};

beforeAll(async () => {
  earlierUnlocks = (await db().select({ id: unlockEvent.id }).from(unlockEvent)).map((e) => e.id);
  starts = await firstNumbers();
  original = new Map(
    (
      await db()
        .select()
        .from(institution)
        .where(inArray(institution.id, [RZG, RLC]))
    ).map((r) => [r.id, r]),
  );
});
afterEach(async () => {
  await withActor(ADMIN, "cleanup", async (tx) => {
    await tx.update(academicYear).set({ receiptStart: 1, creditNoteStart: 1 }).where(inArray(academicYear.id, YEARS));
    for (const r of original.values())
      await tx
        .update(institution)
        .set({ ...Object.fromEntries(SETTINGS.map((k) => [k, r[k]])), trn: r.trn, iban: r.iban, bankName: r.bankName })
        .where(eq(institution.id, r.id));
  });
});
afterAll(async () => {
  // unlock events are append-only; this file's own go, with triggers off (as unlock-actions.test.ts does)
  await db().transaction(async (tx) => {
    await tx.execute(sql`set local session_replication_role = replica`);
    await tx.delete(unlockEvent).where(notInArray(unlockEvent.id, earlierUnlocks));
  });
  if (made.length) await cleanBooks(made);
});

describe("receipt settings on the institution record (F7)", () => {
  it("after the migration both institutions number receipts and credit notes from 1 in their own formats", () => {
    expect(SETTINGS.map((k) => original.get(RZG)![k])).toEqual(["RZG-T{T}-{YYYY}-{NNNN}", "RZG-CN-{YYYY}-{NNNN}"]);
    expect(SETTINGS.map((k) => original.get(RLC)![k])).toEqual(["RLC-T{T}-{YYYY}-{NNNN}", "RLC-CN-{YYYY}-{NNNN}"]);
    expect(starts.map((y) => [y.receiptStart, y.creditNoteStart])).toEqual([
      [1, 1],
      [1, 1],
    ]);
  });

  it("a save stores the TRN and IBAN compact and writes change_log with the actor and reason 'unlock'", async () => {
    const [{ m }] = await db()
      .select({ m: max(changeLog.id) })
      .from(changeLog);
    const r = await saveReceiptSettings(
      ADMIN,
      settings(RLC, { trn: "100 2345 6789 0003", iban: "AE07 0331 2345 6789 0123 456", bankName: "Example Bank" }),
    );
    expect(r).toEqual({ ok: true });
    expect(await read(RLC)).toMatchObject({ trn: "100234567890003", iban: "AE070331234567890123456" });
    const logs = await db()
      .select()
      .from(changeLog)
      .where(and(gt(changeLog.id, m ?? 0), eq(changeLog.rowId, RLC)));
    expect(logs).toHaveLength(1);
    expect(logs[0]).toMatchObject({ actorUserId: ADMIN, reason: "unlock", tableName: "institution" });
  });

  it("receipts and credit notes of one institution need different formats; nothing is written", async () => {
    const [{ m }] = await db()
      .select({ m: max(changeLog.id) })
      .from(changeLog);
    const same = settings(RLC, { receiptNoFormat: "rlc-CN-{YYYY}-{NNN}", trn: "100234567890003" }); // but for the width
    expect(code(await saveReceiptSettings(ADMIN, same))).toBe("same_format");
    expect(await read(RLC)).toEqual(original.get(RLC));
    expect(
      await db()
        .select()
        .from(changeLog)
        .where(gt(changeLog.id, m ?? 0)),
    ).toEqual([]);
  });

  it("each institution's formats are its own: both may use the same one (A6)", async () => {
    const same = { receiptNoFormat: "R-{YYYY}-{NNNN}" };
    const both = await Promise.all([
      saveReceiptSettings(ADMIN, settings(RLC, same)),
      saveReceiptSettings(ADMIN, settings(RZG, same)),
    ]);
    expect(both.map(code)).toEqual(["ok", "ok"]);
    expect([await read(RLC), await read(RZG)]).toMatchObject([same, same]);
  });

  it("the first numbers are saved on the year the form shows, one of the institution's own (DR-51)", async () => {
    const year = { id: YEAR, receiptStart: "1500", creditNoteStart: "40" };
    expect(await saveReceiptSettings(ADMIN, settings(RLC, { year }))).toEqual({ ok: true });
    const changed = async () => (await firstNumbers()).filter((y) => y.receiptStart !== 1 || y.creditNoteStart !== 1);
    expect(await changed()).toMatchObject([{ id: YEAR, receiptStart: 1500, creditNoteStart: 40 }]);
    // the other institution's year is refused, and the settings sent with it are not written either
    const other = settings(RZG, { year: { ...year, receiptStart: "9" }, trn: "100234567890003" });
    expect(code(await saveReceiptSettings(ADMIN, other))).toBe("not_found");
    expect(await changed()).toMatchObject([{ id: YEAR, receiptStart: 1500 }]);
    expect((await read(RZG)).trn).toBe(original.get(RZG)!.trn);
  });
});

describe("a new institution's numbering (decision 7)", () => {
  it("gets <SHORT_CODE>-T{T}-{YYYY}-{NNNN} and <SHORT_CODE>-CN-{YYYY}-{NNNN}", async () => {
    const input = { name: "Test QQA", shortCode: "QQA", admissionNoFormat: "QQA-{YYYY}-{NNN}", admissionNoStart: 1 };
    expect(await saveInstitution(ADMIN, input)).toEqual({ ok: true });
    const [r] = await db().select().from(institution).where(eq(institution.shortCode, "QQA"));
    made.push(r.id);
    expect(SETTINGS.map((k) => r[k])).toEqual(["QQA-T{T}-{YYYY}-{NNNN}", "QQA-CN-{YYYY}-{NNNN}"]);
  });
});

describe("saveReceiptSettingsAction and the Receipts switch (screen 10)", () => {
  const COORD = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
  const ACCOUNTANT = "eeeeeeee-0000-4000-8000-000000000001"; // no such account: authorize decides on the role alone

  it("validates first: a bad IBAN is refused before anyone is asked who they are", async () => {
    session.user = null; // requireUser would throw if it were reached
    expect(
      await saveReceiptSettingsAction(RLC, formOf(settings(RLC, { iban: "AE08 0331 2345 6789 0123 456" }))),
    ).toMatchObject({
      ok: false,
      error: { code: "invalid", message: expect.stringContaining("check digits") },
    });
  });
  it("then authorizes: an officer, an accountant and a coordinator are refused, nothing written", async () => {
    for (const [id, role] of [
      [OFFICER, "admission_officer"],
      [ACCOUNTANT, "accountant"],
      [COORD, "academic_coordinator"],
    ] as const) {
      as(id, role, RLC);
      expect(code(await saveReceiptSettingsAction(RLC, formOf(settings(RLC, { trn: "100234567890003" }))))).toBe(
        "forbidden",
      );
      expect(code(await unlockAction("masters", "receipts", RLC))).not.toBe("ok");
    }
    expect((await read(RLC)).trn).toBe(original.get(RLC)!.trn);
  });
  it("then calls the workflow: the super admin's unlock is recorded and the save lands, a refusal comes back typed", async () => {
    as(ADMIN, "super_admin");
    expect(await unlockAction("masters", "receipts", RLC)).toEqual({ ok: true });
    const [event] = await db()
      .select()
      .from(unlockEvent)
      .where(and(eq(unlockEvent.recordId, RLC), eq(unlockEvent.section, "receipts")));
    expect(event).toMatchObject({ actorUserId: ADMIN, record: "masters" });
    const year = { "year.id": YEAR, "year.receiptStart": "250", "year.creditNoteStart": "1" };
    const sent = formOf({ ...settings(RLC, { trn: "100234567890003" }), ...year });
    expect(await saveReceiptSettingsAction(RLC, sent)).toEqual({ ok: true });
    expect((await firstNumbers()).find((y) => y.id === YEAR)!.receiptStart).toBe(250);
    expect((await read(RLC)).trn).toBe("100234567890003");
    expect(
      code(await saveReceiptSettingsAction(RLC, formOf(settings(RLC, { receiptNoFormat: "RLC-CN-{YYYY}-{NNNN}" })))),
    ).toBe("same_format");
  });
});
