import "./setup";
import { rolesFor } from "./users";
import type { Role } from "@/lib/authz";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { SessionUser } from "@/lib/auth";
import { db } from "@/lib/db/client";
import { application } from "@/lib/db/schema";
import { fixtures, RLC, RZG, row, YEAR } from "./forms";

// The real server actions, with only the session, Next's cache and redirect stubbed: what a crafted request reaches.
const session = vi.hoisted(() => ({ user: null as unknown }));
vi.mock("@/lib/auth", () => ({ requireUser: async () => session.user }));
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));
vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new Error(`redirect:${url}`);
  },
}));
const actions = await import("@/lib/actions/review");

const as = (role: Role, ...institutionIds: string[]): SessionUser => ({
  id: role === "admission_officer" ? "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb" : "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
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

const f = fixtures(`m5act-${Date.now()}`);
let form: string;
beforeAll(async () => {
  form = await f.submit();
  await f.confirm(form);
  await db()
    .update(application)
    .set({ photoPath: `applications/${form}/photo.jpg` })
    .where(eq(application.id, form));
});
afterAll(f.cleanup);
beforeEach(() => {
  session.user = as("admission_officer", RLC);
});

/** Every fee and approve action of screen 6, called with a given id. */
const everyAction = (id: string) => ({
  fees: () => actions.saveFeesAction(id, fd({ version: "0", "amount.tuition": "1", "shown.tuition": "6800" })),
  discount: () => actions.saveDiscountAction(id, fd({ version: "0", name: "Crafted", percent: "100" })),
  approve: () => actions.approveAction(id, undefined, fd({ version: "0", fees: "[]" })),
});
const untouched = async () =>
  expect(await row(form)).toMatchObject({ status: "submitted", feePlanId: null, academicYearId: YEAR });

describe("who may change fees and approve (requirements §5, roadmap M5 tests)", () => {
  it("an academic coordinator cannot unlock fees or discounts, approve, or bulk approve", async () => {
    session.user = as("academic_coordinator", RLC);
    for (const [name, run] of Object.entries(everyAction(form)))
      expect(await run(), name).toMatchObject({ ok: false, error: { code: "not_found" } });
    expect(await actions.bulkApproveAction(undefined, fd({ [`approve.${form}`]: "on" }))).toMatchObject({
      ok: false,
      error: { message: "Approved 0 of 1. 1 not available to you." },
    });
    await untouched();
  });

  it("an officer of another institution cannot reach the form by its id", async () => {
    session.user = as("admission_officer", RZG);
    for (const [name, run] of Object.entries(everyAction(form)))
      expect(await run(), name).toMatchObject({ ok: false, error: { code: "not_found" } });
    expect(await actions.bulkApproveAction(undefined, fd({ [`approve.${form}`]: "on" }))).toMatchObject({ ok: false });
    await untouched();
  });

  it("malformed and unknown ids are typed refusals, never a crash", async () => {
    for (const id of ["not-a-uuid", crypto.randomUUID()])
      for (const [name, run] of Object.entries(everyAction(id)))
        expect(await run(), `${name} ${id}`).toMatchObject({ ok: false, error: { code: "not_found" } });
    expect(await actions.bulkApproveAction(undefined, fd({ "approve.not-a-uuid": "on" }))).toMatchObject({
      ok: false,
      error: { code: "invalid" },
    });
    expect(await actions.bulkApproveAction(undefined, fd({ [`approve.${crypto.randomUUID()}`]: "on" }))).toMatchObject({
      ok: false,
      error: { message: "Approved 0 of 1. 1 not available to you." },
    });
  });

  it("crafted bodies are refused: unknown keys, fils, a stale version, a form that is not FormData", async () => {
    expect(await actions.saveFeesAction(form, fd({ version: "0", status: "approved" }))).toMatchObject({
      ok: false,
      error: { code: "invalid" },
    });
    expect(await actions.saveFeesAction(form, fd({ version: "0", "amount.tuition": "6800.50" }))).toMatchObject({
      ok: false,
      error: { code: "invalid" },
    });
    expect(await actions.saveDiscountAction(form, fd({ version: "7", name: "X", percent: "1" }))).toMatchObject({
      ok: false,
      error: { code: "stale" },
    });
    expect(await actions.approveAction(form, undefined, fd({ confirmLink: "on", status: "x" }))).toMatchObject({
      ok: false,
      error: { code: "invalid" },
    });
    expect(await actions.saveFeesAction(form, 42 as unknown as FormData)).toMatchObject({ ok: false });
    await untouched();
  });

  it("the officer of that institution can (positive control), and Continue to fees opens the Fees tab", async () => {
    expect(
      await actions.saveDiscountAction(form, fd({ version: "0", name: "Staff child", percent: "5", flat: "" })),
    ).toEqual({
      ok: true,
    });
    expect(
      await actions.saveFeesAction(form, fd({ version: "2", "amount.tuition": "6500", "shown.tuition": "6800" })),
    ).toEqual({
      ok: true,
    });
    expect(await actions.bulkApproveAction(undefined, fd({ [`approve.${form}`]: "on" }))).toEqual({
      ok: true,
      message: "Approved 1 of 1.",
    });
    expect((await row(form)).status).toBe("approved");

    const next = await f.submit();
    const r = await row(next);
    await expect(
      actions.confirmAction(
        next,
        undefined,
        fd({
          version: String(r.version),
          gradeId: r.gradeId,
          admissionType: "new",
          admissionNo: `RZ-2027-${String(Date.now() % 100000).padStart(5, "0")}`,
          admissionDate: "2026-11-16",
        }),
      ),
    ).rejects.toThrow(`redirect:/applications/${next}/fees`);
  });
});
