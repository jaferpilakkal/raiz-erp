// Stage 5 task 4.2 (Y4): the new photo and Emirates ID an answer brings, and the child's own that it never touches.
import "./setup";
import { eq, inArray } from "drizzle-orm";
import sharp from "sharp";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { db } from "@/lib/db/client";
import { academicYear, application, reRegistration, student } from "@/lib/db/schema";
import { reRegisterInput } from "@/lib/validators/reregistration";
import { reRegister } from "@/lib/workflows/reregistration";
import { yearAt } from "./books";
import { areaId, code, OFFICER, RLC } from "./forms";
import { portal, type Child } from "./family-portal";

// Storage in memory: CI's check job has no Storage key; the real private buckets are exercised by e2e
const { storage, refused } = vi.hoisted(() => ({ storage: new Map<string, Buffer>(), refused: new Set<string>() }));
vi.mock("@/lib/auth/supabase", async (real) => ({
  ...(await real<typeof import("@/lib/auth/supabase")>()),
  supabaseAdmin: () => ({
    storage: {
      from: (bucket: string) => ({
        upload: async (path: string, body: Buffer) =>
          refused.has(bucket)
            ? { error: { message: "refused" } }
            : (storage.set(`${bucket}/${path}`, Buffer.from(body)), { error: null }),
        download: async (path: string) => {
          const b = storage.get(`${bucket}/${path}`);
          return b ? { data: new Blob([new Uint8Array(b)]), error: null } : { data: null, error: { message: "none" } };
        },
        remove: async (paths: string[]) => (paths.forEach((p) => storage.delete(`${bucket}/${p}`)), { error: null }),
      }),
    },
  }),
}));

const DAY = "2027-05-01";
const TAG = `s5files-${Date.now()}`;
const EMAIL = `${TAG}@example.com`;
const p = portal(TAG);
let c: Child;
let next = "";
let own = ""; // the child's own photo

const picture = (background: string) =>
  sharp({ create: { width: 40, height: 50, channels: 3, background } })
    .jpeg()
    .toBuffer();
/** A staged part, as choosing a file leaves it. */
const part = async (background: string) => {
  const token = `${crypto.randomUUID()}.jpg`;
  storage.set(`uploads/parts/${token}`, await picture(background));
  return token;
};
const form = async () => (await db().select().from(application).where(eq(application.studentId, c.studentId)))[0];
const send = async (files: { photo?: Buffer; emiratesId?: string[] }) =>
  reRegister(
    { userId: OFFICER },
    reRegisterInput.parse({
      enrolmentId: c.enrolmentId,
      version: (await form())?.version ?? 0,
      email: EMAIL,
      fatherMobile: "+971 50 000 0101",
      areaId: await areaId("Baniyas", RLC),
      villaDetails: "Villa 1",
      transportOptIn: "no",
    }),
    files,
    DAY,
  );
const kept = (bucket: string) => [...storage.keys()].filter((k) => k.startsWith(`${bucket}/`)).sort();

beforeAll(async () => {
  next = await yearAt(RLC, { label: "2028-2029", startDate: "2028-04-01", endDate: "2029-03-31" });
  await db()
    .update(academicYear)
    .set({ reregOpens: "2027-04-10", reregCloses: "2027-06-30", reregOpenedAt: new Date() })
    .where(eq(academicYear.id, next));
  c = await p.admit(EMAIL, { studentName: `Aisha ${TAG}` });
  own = `applications/${crypto.randomUUID()}/photo-0123456789ab.jpg`;
  storage.set(`photos/${own}`, await picture("#123456"));
  await db().update(student).set({ photoPath: own }).where(eq(student.id, c.studentId));
  await db().insert(reRegistration).values({
    studentId: c.studentId,
    enrolmentId: c.enrolmentId,
    institutionId: RLC,
    academicYearId: next,
    askedAt: new Date(),
  });
}, 60_000);
afterAll(async () => {
  await db().delete(reRegistration).where(eq(reRegistration.studentId, c.studentId));
  await db()
    .delete(application)
    .where(inArray(application.studentId, [c.studentId]));
  await p.cleanup();
  await db().delete(academicYear).where(eq(academicYear.id, next));
});

it("stores nothing when Storage refuses a file", async () => {
  refused.add("documents");
  const parts = [await part("#aaaaaa")];
  expect(await send({ photo: await picture("#ff0000"), emiratesId: parts })).toMatchObject({
    ok: false,
    error: { fields: { "doc.emiratesId": expect.any(String) } },
  });
  refused.clear();
  expect(await form()).toBeUndefined();
  expect(kept("photos")).toEqual([`photos/${own}`]);
  expect(kept("documents")).toEqual([]);
  expect(kept("uploads")).toEqual([`uploads/parts/${parts[0]}`]); // still there to send again
});

it("keeps the new files on the form, then the newer ones instead, and never the child's own", async () => {
  expect(await send({ photo: await picture("#ff0000"), emiratesId: [await part("#bbbbbb")] })).toEqual({ ok: true });
  const first = (await form())!;
  expect(first.photoPath).toContain(`applications/${first.id}/`);
  expect(kept("photos")).toEqual([`photos/${first.photoPath}`, `photos/${own}`].sort());
  expect(kept("documents")).toEqual([`documents/${first.emiratesIdDocPath}`]);
  const [row] = await db().select().from(reRegistration).where(eq(reRegistration.studentId, c.studentId));
  expect(row!.changed).toEqual(["emirates_id", "photo"]);

  // the same picture again writes over its own file and keeps it
  expect(await send({ photo: await picture("#ff0000") })).toEqual({ ok: true });
  expect(kept("photos")).toContain(`photos/${first.photoPath}`);

  expect(await send({ photo: await picture("#00ff00"), emiratesId: [await part("#cccccc")] })).toEqual({ ok: true });
  const second = (await form())!;
  expect(second.id).toBe(first.id);
  expect(second.photoPath).not.toBe(first.photoPath);
  expect(kept("photos")).toEqual([`photos/${second.photoPath}`, `photos/${own}`].sort());
  expect(kept("documents")).toEqual([`documents/${second.emiratesIdDocPath}`]);
  expect((await db().select().from(student).where(eq(student.id, c.studentId)))[0]!.photoPath).toBe(own);
});

it("asks for a part that is gone again", async () => {
  expect(code(await send({ emiratesId: [`${crypto.randomUUID()}.jpg`] }))).toBe("invalid");
});
