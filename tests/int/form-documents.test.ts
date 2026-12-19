import "./setup";
import { rolesFor } from "./users";
import type { Role } from "@/lib/authz";
import { and, eq, sql } from "drizzle-orm";
import { PDFDocument } from "pdf-lib";
import sharp from "sharp";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { SessionUser } from "@/lib/auth";
import { db } from "@/lib/db/client";
import { changeLog, enrolment, student } from "@/lib/db/schema";
import { PART_ERROR } from "@/lib/uploads/document";
import type { DocumentParts } from "@/lib/validators/documents";
import { approveApplication } from "@/lib/workflows/approve";
import { fixtures, OFFICER, RLC, row, RZG } from "./forms";

// The form's documents (owner, 7 Dec 2026, ADR-038): the real server actions and workflows, with only the session, the
// caller's address, Next's cache and Storage stubbed (CI has no Storage key; e2e uses the real private buckets).
const session = vi.hoisted(() => ({ user: null as unknown, ip: "" }));
vi.mock("@/lib/auth", () => ({ requireUser: async () => session.user, getUser: async () => session.user }));
vi.mock("@/lib/auth/client-ip", () => ({ clientIp: async () => session.ip }));
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));
vi.mock("@/lib/applications/form-limit", async (real) => ({
  ...(await real<typeof import("@/lib/applications/form-limit")>()),
  UPLOAD_LIMIT: { max: 3, windowSeconds: 600 }, // the real 200 would take 200 uploads to reach
}));
const { storage, removed, refused } = vi.hoisted(() => ({
  storage: new Map<string, Buffer>(),
  refused: new Set<string>(), // paths whose upload fails
  removed: [] as { bucket: string; names: string[] }[],
}));
vi.mock("@/lib/auth/supabase", async (real) => ({
  ...(await real<typeof import("@/lib/auth/supabase")>()),
  supabaseAdmin: () => ({
    storage: {
      from: (bucket: string) => ({
        upload: async (path: string, body: Buffer) =>
          refused.has(path)
            ? { error: { message: "refused" } }
            : (storage.set(`${bucket}/${path}`, Buffer.from(body)), { error: null }),
        download: async (path: string) => {
          const b = storage.get(`${bucket}/${path}`);
          return b
            ? { data: new Blob([new Uint8Array(b)]), error: null }
            : { data: null, error: { message: "Object not found" } };
        },
        createSignedUrl: async (path: string, seconds: number) => ({
          data: storage.has(`${bucket}/${path}`)
            ? { signedUrl: `https://signed.test/${bucket}/${path}?s=${seconds}` }
            : null,
          error: null,
        }),
        remove: async (names: string[]) => {
          removed.push({ bucket, names });
          names.forEach((p) => storage.delete(`${bucket}/${p}`));
          return { error: null };
        },
      }),
    },
  }),
}));
const { uploadPartAction } = await import("@/lib/actions/uploads");
const review = await import("@/lib/actions/review");
const students = await import("@/lib/actions/students");
const { storeDocuments, sweepParts } = await import("@/lib/workflows/uploads");
const route = await import("@/app/api/record-documents/[kind]/[id]/[key]/route");
const open = async (kind: string, id: string, key: string) => {
  const res = await route.GET(new Request("http://test.local"), { params: Promise.resolve({ kind, id, key }) });
  return { status: res.status, to: res.headers.get("location") };
};

const TAG = `docs-${Date.now()}`;
const as = (role: Role, ...institutionIds: string[]): SessionUser => ({
  id: OFFICER,
  ...rolesFor(role, institutionIds),
  isActive: true,
  institutionIds,
  fullName: "Test",
  email: null,
  employmentId: null,
});
const officer = as("admission_officer", RLC);

const pdf = async (pageCount: number) => {
  const d = await PDFDocument.create();
  for (let i = 0; i < pageCount; i++) d.addPage([300, 400]);
  return Buffer.from(await d.save({ useObjectStreams: false }));
};
const png = () =>
  sharp({ create: { width: 60, height: 40, channels: 3, background: "#4a7" } })
    .png()
    .toBuffer();
const fileForm = (bytes: Buffer, name: string, type: string) => {
  const form = new FormData();
  form.set("file", new File([new Uint8Array(bytes)], name, { type }));
  return form;
};
const fd = (o: Record<string, string>) => {
  const form = new FormData();
  for (const [k, v] of Object.entries(o)) form.set(k, v);
  return form;
};
/** A file chosen and sent by a signed-in member of staff, so no connection's limit counts it. */
async function staged(bytes: Buffer | Promise<Buffer>, name = "scan.pdf", type = "application/pdf") {
  const was = session.user;
  session.user = officer;
  const r = await uploadPartAction(fileForm(await bytes, name, type));
  session.user = was;
  if (!r.ok) throw new Error(r.message);
  return r.token;
}
const parts = (o: Partial<DocumentParts>): DocumentParts => ({
  emiratesId: [],
  sponsorEmiratesId: [],
  passport: [],
  other: [],
  ...o,
});
const pagesOf = async (path: string | null) =>
  (await PDFDocument.load(storage.get(`documents/${path}`)!)).getPageCount();
const inBucket = (bucket: string) => [...storage.keys()].filter((k) => k.startsWith(`${bucket}/`));

const f = fixtures(TAG);
afterAll(() => f.cleanup());
beforeEach(() => {
  session.user = null;
  removed.length = 0;
});

describe("uploadPartAction: each file as it is chosen", () => {
  it("re-encodes a photo and keeps a PDF, each under a random token in the uploads bucket", async () => {
    session.ip = `${TAG}-a`;
    const photo = await uploadPartAction(fileForm(await png(), "front.png", "image/png"));
    expect(photo).toEqual({ ok: true, token: expect.stringMatching(/^[0-9a-f-]{36}\.jpg$/) });
    const jpeg = storage.get(`uploads/parts/${photo.ok && photo.token}`)!;
    expect((await sharp(jpeg).metadata()).format).toBe("jpeg");

    const scan = await pdf(1);
    const kept = await uploadPartAction(fileForm(scan, "scan.pdf", "application/pdf"));
    expect(kept).toEqual({ ok: true, token: expect.stringMatching(/^[0-9a-f-]{36}\.pdf$/) });
    expect(storage.get(`uploads/parts/${kept.ok && kept.token}`)).toEqual(scan);
  });

  it("refuses what is neither a photo nor a PDF, a locked PDF and an empty choice; nothing is kept", async () => {
    session.ip = `${TAG}-b`;
    const before = inBucket("uploads").length;
    const locked = Buffer.from(
      (await pdf(1)).toString("latin1").replace("trailer\n<<", "trailer\n<<\n/Encrypt << /Filter /Standard >>"),
      "latin1",
    );
    expect(await uploadPartAction(fileForm(Buffer.from("plain text"), "notes.txt", "text/plain"))).toEqual({
      ok: false,
      message: PART_ERROR.not_a_document,
    });
    expect(await uploadPartAction(fileForm(locked, "locked.pdf", "application/pdf"))).toEqual({
      ok: false,
      message: PART_ERROR.locked,
    });
    expect(await uploadPartAction(new FormData())).toEqual({ ok: false, message: "Choose a file." });
    expect(inBucket("uploads")).toHaveLength(before);
  });

  it("limits a connection's files; signed-in staff are not limited", async () => {
    session.ip = `${TAG}-c`;
    for (let i = 0; i < 3; i++)
      expect(await uploadPartAction(fileForm(await pdf(1), "scan.pdf", "application/pdf"))).toMatchObject({ ok: true });
    expect(await uploadPartAction(fileForm(await pdf(1), "scan.pdf", "application/pdf"))).toEqual({
      ok: false,
      message: "Too many files from your connection. Please wait a few minutes and try again.",
    });
    session.user = officer;
    expect(await uploadPartAction(fileForm(await pdf(1), "scan.pdf", "application/pdf"))).toMatchObject({ ok: true });
  });
});

describe("submitApplication with documents", () => {
  it("joins each document's files into one PDF under the form; the parts go after the commit", async () => {
    const front = await staged(png(), "front.png", "image/png");
    const back = await staged(pdf(2));
    const passport = await staged(pdf(1));
    const id = await f.submit({}, parts({ emiratesId: [front, back], passport: [passport] }));
    const a = await row(id);
    expect(a.emiratesIdDocPath).toMatch(new RegExp(`^applications/${id}/emiratesId-[0-9a-f]{12}\\.pdf$`));
    expect(await pagesOf(a.emiratesIdDocPath)).toBe(3);
    expect(await pagesOf(a.passportDocPath)).toBe(1);
    expect([a.sponsorEmiratesIdDocPath, a.otherDocPath]).toEqual([null, null]);
    for (const t of [front, back, passport]) expect(storage.has(`uploads/parts/${t}`)).toBe(false);
  });

  it("a file no longer staged is asked for again, and nothing is stored", async () => {
    const kept = await staged(pdf(1));
    const before = inBucket("documents").length;
    await expect(
      f.submit({}, parts({ emiratesId: [kept], passport: ["00000000-0000-4000-8000-000000000000.pdf"] })),
    ).rejects.toThrow("Passport: choose the file again.");
    expect(inBucket("documents")).toHaveLength(before);
    expect(storage.has(`uploads/parts/${kept}`)).toBe(true); // still there for the resend
  });
});

describe("screen 5: saveDocumentsAction (validate → authorize → saveApplicationDocuments)", () => {
  it("a chosen document replaces the form's and its old file is deleted; the others keep theirs; audited", async () => {
    const id = await f.submit({}, parts({ passport: [await staged(pdf(1))], other: [await staged(pdf(1))] }));
    const before = await row(id);
    session.user = officer;
    const form = fd({ version: String(before.version), "doc.passport": await staged(pdf(2)) });
    expect(await review.saveDocumentsAction(id, form)).toEqual({ ok: true });
    const after = await row(id);
    expect(after.passportDocPath).not.toBe(before.passportDocPath);
    expect(await pagesOf(after.passportDocPath)).toBe(2);
    expect(storage.has(`documents/${before.passportDocPath}`)).toBe(false);
    expect(after.otherDocPath).toBe(before.otherDocPath);
    expect(storage.has(`documents/${before.otherDocPath}`)).toBe(true);
    expect(after.version).toBe(before.version + 1);
    const [log] = await db()
      .select()
      .from(changeLog)
      .where(and(eq(changeLog.rowId, id), eq(changeLog.action, "update")));
    expect(log).toMatchObject({ actorUserId: OFFICER, reason: "unlock" });
    expect(log.changedColumns).toContain("passport_doc_path");
  });

  it("refuses another centre's officer as if the form did not exist, no file, a stale version, a decided form", async () => {
    const id = await f.submit();
    const { version } = await row(id);
    const docsBefore = inBucket("documents").length;
    session.user = as("admission_officer", RZG);
    const chosen = { "doc.passport": await staged(pdf(1)) };
    expect(await review.saveDocumentsAction(id, fd({ version: String(version), ...chosen }))).toMatchObject({
      ok: false,
      error: { code: "not_found" },
    });
    session.user = officer;
    expect(await review.saveDocumentsAction(id, fd({ version: String(version) }))).toMatchObject({
      ok: false,
      error: { code: "invalid", message: "Choose a file for at least one document." },
    });
    expect(await review.saveDocumentsAction(id, fd({ version: String(version - 1 || 9), ...chosen }))).toMatchObject({
      ok: false,
      error: { code: "stale" },
    });
    await f.confirm(id);
    expect((await approveApplication(OFFICER, id)).ok).toBe(true);
    const decided = await row(id);
    expect(await review.saveDocumentsAction(id, fd({ version: String(decided.version), ...chosen }))).toMatchObject({
      ok: false,
      error: { code: "closed" },
    });
    expect(inBucket("documents")).toHaveLength(docsBefore);
    expect(decided.passportDocPath).toBeNull();
  });
});

describe("screen 12: saveDocumentsAction (validate → authorize → saveStudentDocuments)", () => {
  it("approval copies the form's documents; a new one goes under the student and the form keeps its own", async () => {
    const id = await f.submit({}, parts({ passport: [await staged(pdf(1))] }));
    await f.confirm(id);
    expect((await approveApplication(OFFICER, id)).ok).toBe(true);
    const form = await row(id);
    const [e] = await db().select().from(enrolment).where(eq(enrolment.applicationId, id));
    const studentOf = async () => (await db().select().from(student).where(eq(student.id, e.studentId)))[0];
    expect((await studentOf()).passportDocPath).toBe(form.passportDocPath);

    session.user = as("admission_officer", RZG);
    const chosen = () => staged(pdf(2));
    expect(await students.saveDocumentsAction(e.id, fd({ "doc.passport": await chosen() }))).toMatchObject({
      ok: false,
      error: { code: "not_found" },
    });
    session.user = officer;
    expect(await students.saveDocumentsAction(e.id, fd({ "doc.passport": await chosen() }))).toEqual({ ok: true });
    const s = await studentOf();
    expect(s.passportDocPath).toMatch(new RegExp(`^students/${e.studentId}/passport-[0-9a-f]{12}\\.pdf$`));
    expect(await pagesOf(s.passportDocPath)).toBe(2);
    expect((await row(id)).passportDocPath).toBe(form.passportDocPath);
    expect(storage.has(`documents/${form.passportDocPath}`)).toBe(true); // the form still shows what the parent sent

    // Open PDF: each click signs a fresh minute's URL after the page's own check; out of scope is a 404
    expect(await open("enrolment", e.id, "passport")).toEqual({
      status: 307,
      to: `https://signed.test/documents/${s.passportDocPath}?s=60`,
    });
    expect(await open("application", id, "passport")).toEqual({
      status: 307,
      to: `https://signed.test/documents/${form.passportDocPath}?s=60`,
    });
    expect((await open("enrolment", e.id, "other")).status).toBe(404); // none stored
    expect((await open("enrolment", e.id, "photo")).status).toBe(404); // not a document
    session.user = as("admission_officer", RZG);
    expect((await open("enrolment", e.id, "passport")).status).toBe(404);
    expect((await open("application", id, "passport")).status).toBe(404);
    session.user = null;
    expect((await open("enrolment", e.id, "passport")).status).toBe(401);
    session.user = officer;
  });
});

describe("storeDocuments", () => {
  it("a refused upload removes what this save stored, never the record's own file it overwrote in place", async () => {
    const own = `students/${crypto.randomUUID()}/passport-aaaaaaaaaaaa.pdf`;
    const fresh = own.replace("passport-aaaaaaaaaaaa", "emiratesId-bbbbbbbbbbbb");
    const failing = own.replace("passport-aaaaaaaaaaaa", "other-cccccccccccc");
    storage.set(`documents/${own}`, Buffer.from("the record's file"));
    refused.add(failing);
    const doc = (key: "passport" | "emiratesId" | "other", path: string) => ({
      key,
      path,
      pdf: Buffer.from(key),
      tokens: [],
    });
    expect(await storeDocuments([doc("passport", own), doc("emiratesId", fresh), doc("other", failing)], [own])).toBe(
      false,
    );
    expect(storage.has(`documents/${own}`)).toBe(true);
    expect(storage.has(`documents/${fresh}`)).toBe(false);
    refused.delete(failing);
  });
});

class Rollback extends Error {}
describe("sweepParts (the daily retention job)", () => {
  it("removes the files staged more than a day ago, and no other", async () => {
    const old = `parts/${crypto.randomUUID()}.pdf`;
    const fresh = `parts/${crypto.randomUUID()}.jpg`;
    await expect(
      db().transaction(async (tx) => {
        await tx.execute(sql`insert into storage.objects (bucket_id, name, created_at) values
          ('uploads', ${old}, now() - interval '25 hours'),
          ('uploads', ${fresh}, now() - interval '23 hours'),
          ('documents', ${`applications/${crypto.randomUUID()}/other-0a1b2c3d4e5f.pdf`}, now() - interval '30 days')`);
        expect(await sweepParts(new Date(), tx)).toBeGreaterThanOrEqual(1);
        const names = removed.flatMap((r) => r.names);
        expect(removed.every((r) => r.bucket === "uploads")).toBe(true);
        expect(names).toContain(old);
        expect(names).not.toContain(fresh);
        throw new Rollback();
      }),
    ).rejects.toThrow(Rollback);
  });
});
