import "./setup";
import { eq, notInArray, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { AuthUser } from "@/lib/authz";
import { db } from "@/lib/db/client";
import { institutionTones } from "@/lib/db/institutions";
import { institution, unlockEvent } from "@/lib/db/schema";
import { RLC, RZG, YEAR, YEAR_RZG } from "./forms";
import { rolesFor } from "./users";

// Roles per institution (docs/plans/roles.md, task 5): an institution admin writes the fee structure, receipt
// settings and class teachers of their own institution only; years, programs, grades and institution details are the
// Super Admin's. The real actions, with only the session stubbed (what a crafted request would reach).
const session = vi.hoisted(() => ({ user: null as unknown }));
vi.mock("@/lib/auth", () => ({ requireUser: async () => session.user }));
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));
const masters = await import("@/lib/actions/masters");
const { unlockAction } = await import("@/lib/actions/unlock");

const SUPER = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const ADMIN_LC = "ffffffff-ffff-4fff-8fff-ffffffffffff"; // seeded institution admin of Raiz Learning Centre
const as = (id: string, role: "super_admin" | "institution_admin", ...inst: string[]) => {
  session.user = { id, ...rolesFor(role, inst), isActive: true, institutionIds: inst, fullName: "Test", email: null };
};
const form = (fields: Record<string, string> = {}) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(fields)) f.set(k, v);
  return f;
};
let earlier: string[]; // unlock events already there: the only ones left after this file
beforeAll(async () => {
  earlier = (await db().select({ id: unlockEvent.id }).from(unlockEvent)).map((e) => e.id);
});
afterAll(async () => {
  // unlock events are append-only (a trigger refuses deletes); this file's own fictional ones go, with triggers off
  await db().transaction(async (tx) => {
    await tx.execute(sql`set local session_replication_role = replica`);
    await tx.delete(unlockEvent).where(notInArray(unlockEvent.id, earlier));
  });
});
const code = (r: { ok: boolean; error?: { code: string } }) => (r.ok ? "ok" : r.error?.code);

async function receiptsForm(institutionId: string) {
  const [i] = await db().select().from(institution).where(eq(institution.id, institutionId));
  return form({
    receiptNoFormat: i.receiptNoFormat,
    creditNoteFormat: i.creditNoteFormat,
    ...(i.trn ? { trn: i.trn } : {}),
  });
}

describe("an institution admin's settings are their own institution's", () => {
  it("the pages learn the colours of their own institutions only", async () => {
    as(ADMIN_LC, "institution_admin", RLC);
    expect(await institutionTones(session.user as AuthUser)).toEqual({ "Raiz Learning Centre": "purple" });
    as(SUPER, "super_admin");
    expect(await institutionTones(session.user as AuthUser)).toMatchObject({
      "Raiz Global": "green",
      "Raiz Learning Centre": "purple",
    });
  });

  it("saves in their institution", async () => {
    as(ADMIN_LC, "institution_admin", RLC);
    expect(code(await masters.saveFeeTableAction(RLC, YEAR, form()))).toBe("ok");
    expect(code(await masters.saveFeeTypesAction(RLC, YEAR, form()))).toBe("ok");
    expect(code(await masters.saveTransportAction(RLC, YEAR, form()))).toBe("ok");
    expect(code(await masters.saveStaffMembersAction(RLC, form()))).toBe("ok");
    expect(code(await masters.saveReceiptSettingsAction(RLC, await receiptsForm(RLC)))).toBe("ok");
  });

  it("is refused in the other institution, for each workflow", async () => {
    as(ADMIN_LC, "institution_admin", RLC);
    const refused = "out_of_scope";
    expect(code(await masters.saveFeeTableAction(RZG, YEAR_RZG, form()))).toBe(refused);
    expect(code(await masters.saveFeeTypesAction(RZG, YEAR_RZG, form()))).toBe(refused);
    expect(code(await masters.saveTransportAction(RZG, YEAR_RZG, form()))).toBe(refused);
    expect(code(await masters.saveStaffMembersAction(RZG, form()))).toBe(refused);
    expect(code(await masters.saveReceiptSettingsAction(RZG, await receiptsForm(RZG)))).toBe(refused);
  });

  it("copy fees needs both the destination and the source", async () => {
    as(ADMIN_LC, "institution_admin", RLC);
    // into the other institution
    expect(code(await masters.copyFeesAction(RZG, YEAR_RZG, undefined, form({ fromInstitutionId: RLC })))).toBe(
      "out_of_scope",
    );
    // from the other institution (its fees are not theirs to read)
    expect(code(await masters.copyFeesAction(RLC, YEAR, undefined, form({ fromInstitutionId: RZG })))).toBe(
      "out_of_scope",
    );
  });

  it("is refused years, programs, grades and institution details", async () => {
    as(ADMIN_LC, "institution_admin", RLC);
    expect(code(await masters.saveYearsAction(RLC, form()))).toBe("forbidden");
    expect(code(await masters.saveProgramsAction(RLC, form()))).toBe("forbidden");
    expect(code(await masters.saveAreasAction(RLC, form()))).toBe("forbidden");
    const fields = { name: "X", shortCode: "XX", admissionNoFormat: "{YYYY}-{NNN}", admissionNoStart: "1" };
    expect(code(await masters.saveInstitutionAction(RLC, form(fields)))).toBe("forbidden");
    // stage 5, decision 9: a fee type's "In use" and next year's fees are the Super Admin's
    const type = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";
    expect(code(await masters.saveFeeTypesAction(RLC, YEAR, form({ [`on.${type}`]: "" })))).toBe("forbidden");
    expect(code(await masters.copyYearFeesAction(RLC))).toBe("forbidden");
  });

  it("the lock switches follow: their own institution's open, the other's and the shared ones stay locked", async () => {
    as(ADMIN_LC, "institution_admin", RLC);
    expect(await unlockAction("masters", "receipts", RLC)).toEqual({ ok: true });
    expect(await unlockAction("masters", "staff_members", RLC)).toEqual({ ok: true });
    expect(await unlockAction("masters", "fees", RLC, YEAR)).toEqual({ ok: true });
    for (const [section, id, year] of [
      ["receipts", RZG],
      ["staff_members", RZG],
      ["fees", RZG, YEAR_RZG],
      ["fee_type", RZG, YEAR_RZG],
      ["transport", RZG, YEAR_RZG],
      ["years", RLC],
      ["programs"],
      ["grades", RLC],
      ["institution", RLC],
    ] as [string, string?, string?][])
      expect(await unlockAction("masters", section, id, year), `${section} ${id}`).toMatchObject({ ok: false });
  });

  it("a Super Admin saves in either institution", async () => {
    as(SUPER, "super_admin");
    expect(code(await masters.saveStaffMembersAction(RZG, form()))).toBe("ok");
    expect(code(await masters.saveYearsAction(RZG, form()))).toBe("ok");
  });
});
