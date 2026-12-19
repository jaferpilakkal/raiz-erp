import "./setup";
import { rolesFor } from "./users";
import type { Role } from "@/lib/authz";
import { and, eq } from "drizzle-orm";
import sharp from "sharp";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { SessionUser } from "@/lib/auth";
import { listApplications } from "@/lib/db/applications";
import { db } from "@/lib/db/client";
import { changeLog } from "@/lib/db/schema";
import { approveApplication } from "@/lib/workflows/approve";
import { fixtures, OFFICER, RLC, row, RZG } from "./forms";

// Screen 5's photo behind the switch: the real server action, with only the session, Next's cache and Storage stubbed.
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
        remove: async (paths: string[]) => (paths.forEach((p) => storage.delete(`${bucket}/${p}`)), { error: null }),
      }),
    },
  }),
}));
const { savePhotoAction } = await import("@/lib/actions/review");
const { dropUnnamedPhoto } = await import("@/lib/workflows/review");

const TAG = `m4photo-${Date.now()}`;
const as = (role: Role, id: string, ...institutionIds: string[]): SessionUser => ({
  id,
  ...rolesFor(role, institutionIds),
  isActive: true,
  institutionIds,
  fullName: "Test",
  email: null,
  employmentId: null,
});
const officer = as("admission_officer", OFFICER, RLC);
/** The section's form: a photo and the version the page showed (the current one unless given). */
const photo = async (id: string, background = "#4a7", version?: number) => {
  const png = await sharp({ create: { width: 40, height: 50, channels: 3, background } })
    .png()
    .toBuffer();
  const form = new FormData();
  form.set("version", String(version ?? (await row(id)).version));
  form.set("photo", new File([new Uint8Array(png)], "child.png", { type: "image/png" }));
  return form;
};
const flags = async (id: string) =>
  (await listApplications(officer, { q: (await row(id)).studentName }))[0].flags as string[];

const f = fixtures(TAG);
afterAll(() => f.cleanup());
beforeEach(() => storage.clear());

describe("savePhotoAction: validate → authorize → saveApplicationPhoto", () => {
  it("stores the photo of an open form, audited as unlock; the Photo missing flag clears", async () => {
    const id = await f.submit();
    expect(await flags(id)).toContain("photo_missing");
    const before = await row(id);
    session.user = officer;
    expect(await savePhotoAction(id, await photo(id))).toEqual({ ok: true });
    const after = await row(id);
    expect(after.photoPath).toMatch(new RegExp(`^applications/${id}/photo-[0-9a-f]{12}\\.jpg$`));
    expect(after.version).toBe(before.version + 1);
    expect([...storage.keys()]).toEqual([`photos/${after.photoPath}`]);
    expect(await flags(id)).not.toContain("photo_missing");
    const [log] = await db()
      .select()
      .from(changeLog)
      .where(and(eq(changeLog.rowId, id), eq(changeLog.action, "update")));
    expect(log).toMatchObject({ actorUserId: OFFICER, reason: "unlock" });
    expect(log.changedColumns).toContain("photo_path");
  });

  it("a new photo replaces the old one and removes its object; the same photo again changes nothing", async () => {
    const id = await f.submit();
    session.user = officer;
    expect(await savePhotoAction(id, await photo(id, "#4a7"))).toEqual({ ok: true });
    const first = (await row(id)).photoPath!;
    expect(await savePhotoAction(id, await photo(id, "#a47"))).toEqual({ ok: true });
    const second = await row(id);
    expect(second.photoPath).not.toBe(first);
    expect([...storage.keys()]).toEqual([`photos/${second.photoPath}`]);
    expect(await savePhotoAction(id, await photo(id, "#a47"))).toEqual({ ok: true });
    expect(await row(id)).toEqual(second); // no new version, and the object it names is still there
    expect([...storage.keys()]).toEqual([`photos/${second.photoPath}`]);
  });

  it("refuses another institution's officer and a coordinator as if the form did not exist; nothing is stored", async () => {
    const id = await f.submit();
    const before = await row(id);
    for (const user of [
      as("admission_officer", "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb", RZG),
      as("academic_coordinator", "cccccccc-cccc-4ccc-8ccc-cccccccccccc", RLC),
    ]) {
      session.user = user;
      expect(await savePhotoAction(id, await photo(id)), user.id).toMatchObject({
        ok: false,
        error: { code: "not_found" },
      });
    }
    expect(storage.size).toBe(0);
    expect(await row(id)).toEqual(before);
  });

  it("refuses a file that is not an image, an empty choice and a crafted id; nothing is stored", async () => {
    const id = await f.submit();
    const before = await row(id);
    session.user = officer;
    const pdf = new FormData();
    pdf.set("version", String(before.version));
    pdf.set("photo", new File([new TextEncoder().encode("%PDF-1.7 not an image")], "child.png", { type: "image/png" }));
    expect(await savePhotoAction(id, pdf)).toMatchObject({
      ok: false,
      error: { code: "not_an_image", fields: { photo: "The photo must be a JPEG, PNG or WebP image." } },
    });
    const none = new FormData();
    none.set("version", String(before.version));
    expect(await savePhotoAction(id, none)).toMatchObject({
      ok: false,
      error: { code: "invalid", fields: { photo: "Choose a photo" } },
    });
    expect(await savePhotoAction("not-a-uuid", await photo(id))).toMatchObject({
      ok: false,
      error: { code: "not_found" },
    });
    expect(storage.size).toBe(0);
    expect(await row(id)).toEqual(before);
  });

  it("refuses a stale page and stores nothing: another officer saved the form since it was opened", async () => {
    const id = await f.submit();
    const opened = (await row(id)).version;
    session.user = officer;
    expect(await savePhotoAction(id, await photo(id, "#4a7"))).toEqual({ ok: true }); // the other officer
    const before = await row(id);
    const objects = [...storage.keys()];
    expect(await savePhotoAction(id, await photo(id, "#a47", opened))).toMatchObject({
      ok: false,
      error: { code: "stale" },
    });
    expect(await row(id)).toEqual(before);
    expect([...storage.keys()]).toEqual(objects);
  });

  it("a decided form stays closed: its photo belongs to the student record (screen 12)", async () => {
    const id = await f.submit();
    await f.confirm(id);
    const approved = await approveApplication(OFFICER, id);
    if (!approved.ok) throw new Error(approved.error.message);
    const before = await row(id);
    session.user = officer;
    expect(await savePhotoAction(id, await photo(id))).toMatchObject({ ok: false, error: { code: "closed" } });
    expect(storage.size).toBe(0);
    expect(await row(id)).toEqual(before);
  });
});

describe("dropUnnamedPhoto: the clean-up after a replacement", () => {
  it("keeps an object the form names again (the same picture saved back meanwhile), removes one it does not", async () => {
    const id = await f.submit();
    session.user = officer;
    expect(await savePhotoAction(id, await photo(id))).toEqual({ ok: true });
    const named = (await row(id)).photoPath!;
    const replaced = `applications/${id}/photo-000000000000.jpg`;
    storage.set(`photos/${replaced}`, Buffer.from("an earlier photo"));
    await dropUnnamedPhoto(OFFICER, id, named);
    await dropUnnamedPhoto(OFFICER, id, replaced);
    expect([...storage.keys()]).toEqual([`photos/${named}`]);
  });
});
