import "./setup";
import { rolesFor } from "./users";
import type { Role } from "@/lib/authz";
import { eq } from "drizzle-orm";
import sharp from "sharp";
import { afterAll, describe, expect, it, vi } from "vitest";
import type { SessionUser } from "@/lib/auth";
import { db } from "@/lib/db/client";
import { enrolment, student } from "@/lib/db/schema";
import { approveApplication } from "@/lib/workflows/approve";
import { fixtures, OFFICER, RLC, RZG } from "./forms";

// The real server actions, with only the session and Next's cache stubbed: what a crafted request would reach.
const session = vi.hoisted(() => ({ user: null as unknown }));
vi.mock("@/lib/auth", () => ({ requireUser: async () => session.user }));
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));
// Storage in memory: CI's check job has no Storage key; the real private bucket is exercised by e2e.
const { storage } = vi.hoisted(() => ({ storage: new Map<string, Buffer>() }));
vi.mock("@/lib/auth/supabase", async (real) => ({
  ...(await real<typeof import("@/lib/auth/supabase")>()),
  supabaseAdmin: () => ({
    storage: {
      from: (bucket: string) => ({
        upload: async (path: string, body: Buffer) => (storage.set(`${bucket}/${path}`, body), { error: null }),
      }),
    },
  }),
}));
const actions = await import("@/lib/actions/students");

const TAG = `m9act-${Date.now()}`;
const as = (role: Role, ...institutionIds: string[]): SessionUser => ({
  id: role === "super_admin" ? "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa" : OFFICER,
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

const f = fixtures(TAG);
afterAll(() => f.cleanup());
const COORD = "cccccccc-cccc-4ccc-8ccc-cccccccccccc"; // Raiz Learning Centre coordinator
const studentRow = async (id: string) => (await db().select().from(student).where(eq(student.id, id)))[0];
const photoForm = async () => {
  const png = await sharp({ create: { width: 40, height: 50, channels: 3, background: "#4a7" } })
    .png()
    .toBuffer();
  const form = new FormData();
  form.set("photo", new File([new Uint8Array(png)], "child.png", { type: "image/png" }));
  return form;
};
const enrolmentRow = async (id: string) => (await db().select().from(enrolment).where(eq(enrolment.id, id)))[0];
async function approved() {
  const id = await f.submit();
  await f.confirm(id);
  const r = await approveApplication(OFFICER, id);
  if (!r.ok) throw new Error(r.error.message);
  return (await db().select().from(enrolment).where(eq(enrolment.applicationId, id)))[0];
}

describe("changeStatusAction: validate → authorize → changeStatus", () => {
  it("refuses a coordinator and another centre's officer as if the student did not exist; the admin may", async () => {
    const e = await approved();
    const form = () =>
      fd({ id: e.id, version: String(e.version), status: "withdrawn", effectiveDate: "2027-02-01", reason: "Moved" });
    for (const user of [as("academic_coordinator", RLC), as("admission_officer", RZG)]) {
      session.user = user;
      expect(await actions.changeStatusAction(undefined, form())).toMatchObject({
        ok: false,
        error: { code: "not_found" },
      });
    }
    expect((await enrolmentRow(e.id)).status).toBe("approved");
    session.user = as("super_admin");
    expect(await actions.changeStatusAction(undefined, form())).toEqual({ ok: true, message: "Status updated." });
    const left = await enrolmentRow(e.id);
    expect(left.status).toBe("withdrawn");

    // back in the same year (C3): the same rule on who may, and the day of return is asked
    const back = (effectiveDate: string) =>
      fd({ id: e.id, version: String(left.version), status: "approved", effectiveDate });
    session.user = as("admission_officer", RZG);
    expect(await actions.changeStatusAction(undefined, back("2027-05-10"))).toMatchObject({
      ok: false,
      error: { code: "not_found" },
    });
    session.user = as("admission_officer", RLC);
    expect(await actions.changeStatusAction(undefined, back(""))).toMatchObject({
      ok: false,
      error: { code: "invalid", fields: { effectiveDate: "Enter a valid date" } },
    });
    expect((await enrolmentRow(e.id)).status).toBe("withdrawn");
    expect(await actions.changeStatusAction(undefined, back("2027-05-10"))).toEqual({
      ok: true,
      message: "Status updated.",
    });
    expect((await enrolmentRow(e.id)).status).toBe("approved");
  });

  it("needs a reason for Withdrawn and a date; never offers Enrolled; a malformed id is not found", async () => {
    const e = await approved();
    session.user = as("admission_officer", RLC);
    const base = { id: e.id, version: String(e.version), status: "withdrawn", effectiveDate: "2027-02-01" };
    expect(await actions.changeStatusAction(undefined, fd({ ...base, reason: "  " }))).toMatchObject({
      ok: false,
      error: { code: "invalid", fields: { reason: "Write the reason for the withdrawal" } },
    });
    expect(
      await actions.changeStatusAction(undefined, fd({ ...base, effectiveDate: "", reason: "Moved" })),
    ).toMatchObject({ ok: false, error: { code: "invalid", fields: { effectiveDate: "Enter a valid date" } } });
    expect(
      await actions.changeStatusAction(undefined, fd({ ...base, status: "enrolled", reason: "Moved" })),
    ).toMatchObject({ ok: false, error: { code: "invalid" } });
    expect(
      await actions.changeStatusAction(undefined, fd({ ...base, id: "not-a-uuid", reason: "Moved" })),
    ).toMatchObject({ ok: false, error: { code: "not_found" } });
    expect(await enrolmentRow(e.id)).toMatchObject({ status: "approved", version: e.version });
  });
});

describe("the student record's actions: authorize against the enrolment's institution first", () => {
  it("another centre's coordinator gets not found for a section and a photo, and nothing is stored", async () => {
    const e = await approved();
    const s = await studentRow(e.studentId);
    session.user = { ...as("academic_coordinator", RZG), id: COORD };
    expect(
      await actions.saveRecordAction(e.id, "father", fd({ version: String(s.version), fatherName: "Crafted" })),
    ).toMatchObject({ ok: false, error: { code: "not_found" } });
    expect(await actions.savePhotoAction(e.id, await photoForm())).toMatchObject({
      ok: false,
      error: { code: "not_found" },
    });
    expect(storage.size).toBe(0);
    expect(await studentRow(e.studentId)).toEqual(s);
  });

  it("the centre's coordinator saves a section and a photo; a crafted section name and an empty photo are refused", async () => {
    const e = await approved();
    const s = await studentRow(e.studentId);
    session.user = { ...as("academic_coordinator", RLC), id: COORD };
    expect(
      await actions.saveRecordAction(e.id, "constructor" as never, fd({ version: String(s.version) })),
    ).toMatchObject({ ok: false, error: { code: "not_found" } });
    expect(await actions.savePhotoAction(e.id, new FormData())).toMatchObject({
      ok: false,
      error: { code: "invalid", fields: { photo: "Choose a photo" } },
    });
    expect(
      await actions.saveRecordAction(e.id, "father", fd({ version: String(s.version), fatherName: "New Father" })),
    ).toEqual({ ok: true });
    expect(await actions.savePhotoAction(e.id, await photoForm())).toEqual({ ok: true });
    const t = await studentRow(e.studentId);
    expect(t.photoPath).toMatch(new RegExp(`^students/${e.studentId}/photo-[0-9a-f]{12}\\.jpg$`));
    expect(storage.has(`photos/${t.photoPath}`)).toBe(true);
  });
});
