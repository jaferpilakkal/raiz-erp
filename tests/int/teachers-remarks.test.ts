import "./setup";
import { eq, inArray, sql } from "drizzle-orm";
import sharp from "sharp";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { SessionUser } from "@/lib/auth";
import type { Role } from "@/lib/authz";
import { db } from "@/lib/db/client";
import { staffAccess, staffMember, teacherRemark, userProfile } from "@/lib/db/schema";
import { myRemarks, remarksOf } from "@/lib/db/teachers/remarks";
import { withActor } from "@/lib/db/with-actor";
import { addRemarkInput, remarksInput } from "@/lib/validators/teachers";
import { addRemark, remarksStamp, saveRemarks, type RemarkFile } from "@/lib/workflows/teachers/remarks";
import { cleanBooks, SUPER, testBooks, type TestBooks } from "./books";
import { code, OFFICER } from "./forms";
import { cleanStaff, dropLogins, personOf, testStaff } from "./staff";
import { authUserFor, rolesFor } from "./users";

// Stage 2 task 4.1: remarks and appreciations about a teacher (T3, gap 10). Storage is a map, the session stubbed.
const store = vi.hoisted(() => new Map<string, Buffer>());
const session = vi.hoisted(() => ({ user: null as unknown }));
vi.mock("@/lib/auth", () => ({ getUser: async () => session.user }));
vi.mock("@/lib/documents/read", () => ({
  signedUrl: async (bucket: string, path: string | null) => path && `https://files.test/${bucket}/${path}`,
}));
vi.mock("@/lib/auth/supabase", () => ({
  supabaseAdmin: () => ({
    storage: {
      from: (bucket: string) => ({
        upload: async (path: string, bytes: Buffer) => {
          store.set(`${bucket}/${path}`, Buffer.from(bytes));
          return { error: null };
        },
        remove: async (paths: string[]) => {
          for (const p of paths) store.delete(`${bucket}/${p}`);
          return { error: null };
        },
      }),
    },
  }),
}));
const { GET } = await import("@/app/api/teacher-files/[kind]/[id]/route");

let a: TestBooks;
let b: TestBooks;
let person: string;
let login: string;
let photo: RemarkFile;
beforeAll(async () => {
  [a, b] = [await testBooks("TRA", null), await testBooks("TRB", null)];
  person = await personOf(await testStaff(a.id, { fullName: "Omar Example" }));
  login = crypto.randomUUID();
  await db().execute(
    sql`insert into auth.users (id, email, aud, role) values (${login}, ${`${login}@example.test`}, 'authenticated', 'authenticated')`,
  );
  await withActor(SUPER, "test", async (tx) => {
    await tx.insert(userProfile).values({ userId: login, fullName: "Omar Example" });
    await tx.update(staffMember).set({ userId: login }).where(eq(staffMember.id, person));
    await tx.insert(staffAccess).values({ userId: login, institutionId: a.id, role: "teacher" });
  });
  const jpeg = await sharp({ create: { width: 40, height: 40, channels: 3, background: "#456" } })
    .jpeg()
    .toBuffer();
  photo = { name: "photo.jpg", bytes: jpeg };
});
afterAll(async () => {
  await db()
    .delete(staffAccess)
    .where(inArray(staffAccess.institutionId, [a.id, b.id]));
  await dropLogins([login]);
  await cleanStaff([a.id, b.id]);
  await cleanBooks([a.id, b.id]);
});

const coordinator = (at = a.id) => authUserFor(OFFICER, "academic_coordinator", at);
const input = (over: object = {}) =>
  addRemarkInput.parse({ institutionId: a.id, staffId: person, kind: "remark", text: "Hand in the plan.", ...over });
const rows = () => remarksOf(person, a.id);
const save = async (over: object, files: Record<string, RemarkFile> = {}, who = coordinator(), seen?: string) =>
  code(
    await saveRemarks(
      who,
      remarksInput.parse({ institutionId: a.id, staffId: person, seen: seen ?? remarksStamp(await rows()), ...over }),
      files,
    ),
  );
const signedIn = (id: string, role: Role, at: string) => {
  session.user = { id, ...rolesFor(role, [at]), isActive: true, institutionIds: [at], fullName: "Test", email: null, employmentId: null } satisfies SessionUser; // prettier-ignore
};
const get = async (id: string, kind = "remark") =>
  (await GET(new Request("http://localhost"), { params: Promise.resolve({ kind, id }) })).status;

describe("remarks about a teacher (T3)", () => {
  it("refuses a file that is not what its name says, and keeps nothing", async () => {
    const text = { name: "plan.pdf", bytes: Buffer.from("not a PDF") };
    expect(code(await addRemark(coordinator(), input(), text))).toBe("not_a_document");
    expect(code(await addRemark(coordinator(), input(), { ...photo, name: "photo.png" }))).toBe("not_a_document");
    expect(await rows()).toEqual([]);
    expect(store.size).toBe(0);
  });

  it("is written and read by this institution's coordinator and the teacher, never the other's", async () => {
    expect(code(await addRemark(coordinator(b.id), input(), photo))).toBe("not_found");
    expect(code(await addRemark(coordinator(b.id), input({ institutionId: b.id }), photo))).toBe("not_found");
    expect(store.size).toBe(0);
    expect(code(await addRemark(coordinator(), input({ kind: "appreciation" }), photo))).toBe("ok");
    const [r] = await rows();
    expect(r).toMatchObject({ kind: "appreciation", text: "Hand in the plan.", fileName: "photo.jpg" });
    expect(r.path).toMatch(new RegExp(`^${a.id}/[0-9a-f-]{36}\\.jpg$`));
    expect(store.has(`teachers/${r.path}`)).toBe(true);
    expect(await remarksOf(person, b.id)).toEqual([]);
    expect((await myRemarks(person)).map((x) => x.id)).toEqual([r.id]);
    expect((await myRemarks(person))[0]).not.toHaveProperty("addedBy");
    expect(await save({ text: { [r.id]: "Changed" } }, {}, coordinator(b.id))).toBe("not_found");

    signedIn(OFFICER, "academic_coordinator", a.id);
    expect(await get(r.id)).toBe(307);
    expect(await get(r.id, "note")).toBe(404);
    signedIn(OFFICER, "academic_coordinator", b.id);
    expect(await get(r.id)).toBe(404);
    signedIn(login, "teacher", a.id);
    expect(await get(r.id)).toBe(307);
  });

  it("is corrected behind the switch, and a removed one stays in the table, as does the old file", async () => {
    const [before] = await rows();
    expect(await save({ text: { [before.id]: "Well done." } }, {}, coordinator(), "old")).toBe("stale");
    expect(await save({ text: { [before.id]: "Well done." } }, { [before.id]: photo })).toBe("ok");
    const [after] = await rows();
    expect(after).toMatchObject({ id: before.id, text: "Well done." });
    expect(after.path).not.toBe(before.path);
    expect(store.has(`teachers/${before.path}`)).toBe(true);

    expect(await save({ gone: { [before.id]: "on" } })).toBe("ok");
    expect(await rows()).toEqual([]);
    expect(await myRemarks(person)).toEqual([]);
    const [kept] = await db().select().from(teacherRemark).where(eq(teacherRemark.id, before.id));
    expect(kept).toMatchObject({ text: "Well done.", removedBy: OFFICER });
    expect(kept.removedAt).not.toBeNull();
    signedIn(OFFICER, "academic_coordinator", a.id);
    expect(await get(before.id)).toBe(404);
    // removed, never deleted, past the screens too
    const gone = withActor(SUPER, "test", (tx) => tx.delete(teacherRemark).where(eq(teacherRemark.id, before.id)));
    await expect(gone).rejects.toThrow();
  });
});
