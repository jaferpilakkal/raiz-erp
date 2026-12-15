import "./setup";
import { rolesFor } from "./users";
import type { Role } from "@/lib/authz";
import { and, eq, gt, inArray, max, notInArray, sql } from "drizzle-orm";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { DEFAULT_ADMISSION_NO_FORMAT } from "@/lib/applications/admission-no";
import type { SessionUser } from "@/lib/auth";
import { db } from "@/lib/db/client";
import { changeLog, institution, unlockEvent } from "@/lib/db/schema";
import { withActor } from "@/lib/db/with-actor";
import { saveInstitution, saveReceiptSettings } from "@/lib/workflows/masters";
import { code, OFFICER, RLC, RZG } from "./forms";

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
    staffId: null,
  } satisfies SessionUser;
};
const formOf = (fields: Record<string, string>) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(fields)) if (k !== "institutionId") f.append(k, v);
  return f;
};

// Screen 10's Receipts box (plan M10, task 4). Fictional TRN and the standard example IBAN only.
const ADMIN = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const SETTINGS = ["receiptNoFormat", "creditNoteFormat", "receiptNoStart", "creditNoteStart"] as const;
type Row = typeof institution.$inferSelect;
let original: Map<string, Row>;
let earlierUnlocks: string[];
const made: string[] = [];

const read = async (id: string) => (await db().select().from(institution).where(eq(institution.id, id)))[0];
const settings = (id: string, over: Record<string, string> = {}) => {
  const r = original.get(id)!;
  return {
    institutionId: id,
    receiptNoFormat: r.receiptNoFormat,
    receiptNoStart: String(r.receiptNoStart),
    creditNoteFormat: r.creditNoteFormat,
    creditNoteStart: String(r.creditNoteStart),
    ...over,
  };
};

beforeAll(async () => {
  earlierUnlocks = (await db().select({ id: unlockEvent.id }).from(unlockEvent)).map((e) => e.id);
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
  if (made.length)
    await withActor(ADMIN, "cleanup", (tx) => tx.delete(institution).where(inArray(institution.id, made)));
});

describe("receipt settings on the institution record (F7)", () => {
  it("after the migration both institutions number receipts and credit notes from 1 in their own formats", () => {
    expect(SETTINGS.map((k) => original.get(RZG)![k])).toEqual([
      "RZG-T{T}-{YYYY}-{NNNN}",
      "RZG-CN-{YYYY}-{NNNN}",
      1,
      1,
    ]);
    expect(SETTINGS.map((k) => original.get(RLC)![k])).toEqual([
      "RLC-T{T}-{YYYY}-{NNNN}",
      "RLC-CN-{YYYY}-{NNNN}",
      1,
      1,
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

  it.each([
    ["RZG's receipt format", "RZG-T{T}-{YYYY}-{NNNN}", "format_taken"],
    ["RZG's receipt format but for the counter width", "rzg-T{T}-{YYYY}-{NNNNNN}", "format_taken"],
    ["RZG's credit-note format", "RZG-CN-{YYYY}-{NNNN}", "format_taken"],
    ["its own credit-note format", "RLC-CN-{YYYY}-{NNN}", "same_format"],
  ])("RLC's receipt format equal to %s is refused, nothing written", async (_, format, why) => {
    const [{ m }] = await db()
      .select({ m: max(changeLog.id) })
      .from(changeLog);
    expect(
      code(await saveReceiptSettings(ADMIN, settings(RLC, { receiptNoFormat: format, trn: "100234567890003" }))),
    ).toBe(why);
    expect(await read(RLC)).toEqual(original.get(RLC));
    expect(
      await db()
        .select()
        .from(changeLog)
        .where(gt(changeLog.id, m ?? 0)),
    ).toEqual([]);
  });

  it("two saves at once that would clash: exactly one succeeds (the rows are locked first)", async () => {
    const results = await Promise.all([
      saveReceiptSettings(ADMIN, settings(RLC, { receiptNoFormat: "ZZ-{YYYY}-{NNNN}" })),
      saveReceiptSettings(ADMIN, settings(RZG, { receiptNoFormat: "ZZ-{YYYY}-{NNN}" })),
    ]);
    expect(results.map(code).sort()).toEqual(["format_taken", "ok"]);
    const formats = [(await read(RLC)).receiptNoFormat, (await read(RZG)).receiptNoFormat];
    expect(formats.filter((f) => f.startsWith("ZZ-"))).toHaveLength(1);
  });
});

describe("a new institution's numbering (decision 7)", () => {
  const add = (shortCode: string) =>
    saveInstitution(ADMIN, {
      name: `Test ${shortCode}`,
      shortCode,
      admissionNoFormat: DEFAULT_ADMISSION_NO_FORMAT,
      admissionNoStart: 1,
      programs: [],
    });

  it("gets <SHORT_CODE>-T{T}-{YYYY}-{NNNN} and <SHORT_CODE>-CN-{YYYY}-{NNNN} from 1", async () => {
    expect(await add("QQA")).toEqual({ ok: true });
    const [r] = await db().select().from(institution).where(eq(institution.shortCode, "QQA"));
    made.push(r.id);
    expect(SETTINGS.map((k) => r[k])).toEqual(["QQA-T{T}-{YYYY}-{NNNN}", "QQA-CN-{YYYY}-{NNNN}", 1, 1]);
  });

  it("is refused while its defaults clash with a format another institution uses", async () => {
    expect(code(await saveReceiptSettings(ADMIN, settings(RLC, { creditNoteFormat: "QQB-CN-{YYYY}-{NN}" })))).toBe(
      "ok",
    );
    expect(code(await add("QQB"))).toBe("format_taken");
    expect(await db().select().from(institution).where(eq(institution.shortCode, "QQB"))).toEqual([]);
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
  it("then calls the workflow: the super admin's unlock is recorded and the save lands, a clash comes back typed", async () => {
    as(ADMIN, "super_admin");
    expect(await unlockAction("masters", "receipts", RLC)).toEqual({ ok: true });
    const [event] = await db()
      .select()
      .from(unlockEvent)
      .where(and(eq(unlockEvent.recordId, RLC), eq(unlockEvent.section, "receipts")));
    expect(event).toMatchObject({ actorUserId: ADMIN, record: "masters" });
    expect(await saveReceiptSettingsAction(RLC, formOf(settings(RLC, { trn: "100234567890003" })))).toEqual({
      ok: true,
    });
    expect((await read(RLC)).trn).toBe("100234567890003");
    expect(
      code(await saveReceiptSettingsAction(RLC, formOf(settings(RLC, { receiptNoFormat: "RZG-T{T}-{YYYY}-{NNNN}" })))),
    ).toBe("format_taken");
  });
});
