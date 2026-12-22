import "./setup";
import { eq, inArray, sql } from "drizzle-orm";
import { PDFDocument } from "pdf-lib";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { SessionUser } from "@/lib/auth";
import type { Role } from "@/lib/authz";
import { today } from "@/lib/db/applications";
import { db } from "@/lib/db/client";
import { circular, circularAudience, circularRead, enrolment, staffAccess } from "@/lib/db/schema";
import { circularList, circularsOfEnrolment, myCirculars } from "@/lib/db/teachers/circulars";
import { withActor } from "@/lib/db/with-actor";
import { circularStamp } from "@/lib/workflows/teachers/circulars";
import { cleanBooks, pupil, SUPER, testBooks, yearAt, type TestBooks } from "./books";
import { broken, code, gradeId, OFFICER } from "./forms";
import { cleanStaff, dropLogins, teacherAt } from "./staff";
import { rolesFor } from "./users";

// Stage 2 tasks 8.1 and 8.2: circulars (T5, decisions 9 and 14, gaps 9 and 11). Storage is a map and the session
// stubbed; the actions, the route, the workflows and the database are real.
const store = vi.hoisted(() => new Map<string, Buffer>());
const session = vi.hoisted(() => ({ user: null as unknown }));
vi.mock("@/lib/auth", () => ({ requireUser: async () => session.user, getUser: async () => session.user }));
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));
vi.mock("@/lib/documents/read", async (real) => ({
  ...(await real<typeof import("@/lib/documents/read")>()),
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
const { postCircularAction, readCircularAction, saveCircularAction, withdrawCircularAction } =
  await import("@/lib/actions/circulars");
const { unlockAction } = await import("@/lib/actions/unlock");
const files = await import("@/app/api/teacher-files/[kind]/[id]/route");

let a: TestBooks;
let b: TestBooks;
let now: string; // a's year of today
let next: string; // the one after it
let g7: string;
let g3: string;
let other: string; // b's Grade 7
let one: string; // 7 A, this year
let two: string; // 7 B, this year
let later7: string; // 7 A, next year
let theirs: string; // b's 7 A
let aisha: string; // in 7 A this year
let yusuf: string; // in 7 A next year
let noor: { person: string; userId: string };
let pdf: Buffer;

const day = (days: number) => new Date(Date.parse(today()) + days * 864e5).toISOString().slice(0, 10);

async function division(at: string, name: string, yearId: string) {
  const [made] = await withActor(SUPER, "test", (tx) =>
    tx.execute<{ id: string }>(sql`
      insert into division (institution_id, academic_year_id, program_id, grade_id, name, capacity)
      select ${at}, ${yearId}, program_id, id, ${name}, 20 from grade
      where institution_id = ${at} and name = 'GRADE-7' returning id`),
  );
  return made.id;
}
const place = (enrolmentId: string, divisionId: string) =>
  withActor(SUPER, "test", (tx) =>
    tx.update(enrolment).set({ divisionId, status: "enrolled" }).where(eq(enrolment.id, enrolmentId)),
  );

beforeAll(async () => {
  [a, b] = [await testBooks("TCA", null), await testBooks("TCB", null)];
  now = await yearAt(a.id, { label: "Now", startDate: day(-100), endDate: day(200) });
  next = await yearAt(a.id, { label: "Next", startDate: day(201), endDate: day(500) });
  const bNow = await yearAt(b.id, { label: "Now", startDate: day(-100), endDate: day(200) });
  [g7, g3, other] = [await gradeId("GRADE-7", a.id), await gradeId("GRADE-3", a.id), await gradeId("GRADE-7", b.id)];
  one = await division(a.id, "A", now);
  two = await division(a.id, "B", now);
  later7 = await division(a.id, "A", next);
  theirs = await division(b.id, "A", bNow);
  aisha = await pupil(a.id, "Aisha Example", now);
  yusuf = await pupil(a.id, "Yusuf Example", next);
  await place(aisha, one);
  await place(yusuf, later7);
  noor = await teacherAt("Noor Example", a.id);
  const doc = await PDFDocument.create();
  doc.addPage();
  pdf = Buffer.from(await doc.save());
});
// what a beforeAll that failed half way left is removed too
afterAll(async () => {
  await db()
    .delete(staffAccess)
    .where(
      inArray(
        staffAccess.institutionId,
        [a?.id, b?.id].filter((id) => id !== undefined),
      ),
    );
  await dropLogins(noor ? [noor.userId] : []);
  await clean([a?.id, b?.id].filter((id) => id !== undefined));
});
async function clean(at: string[]) {
  if (!at.length) return;
  await db().transaction(async (tx) => {
    await tx.execute(sql`set local session_replication_role = replica`); // a circular is never deleted
    const mine = tx.select({ id: circular.id }).from(circular).where(inArray(circular.institutionId, at));
    await tx.delete(circularRead).where(inArray(circularRead.circularId, mine));
    await tx.delete(circularAudience).where(inArray(circularAudience.institutionId, at));
    await tx.delete(circular).where(inArray(circular.institutionId, at));
  });
  await cleanStaff(at);
  await cleanBooks(at);
}

const signIn = (id: string, role: Role, at = a.id) => {
  session.user = { id, ...rolesFor(role, [at]), isActive: true, institutionIds: [at], fullName: "Test", email: null, employmentId: null } satisfies SessionUser; // prettier-ignore
};
const asCoordinator = (at = a.id) => signIn(OFFICER, "academic_coordinator", at);
const asNoor = () => signIn(noor.userId, "teacher");

type Over = Partial<Record<"readers" | "title" | "text" | "scope" | "link", string>> & {
  gradeIds?: string[];
  divisionIds?: string[];
  file?: [Buffer, string];
  extra?: Record<string, string>;
};
const form = ({ file, gradeIds = [], divisionIds = [], extra, ...over }: Over) => {
  const f = new FormData();
  const fields = { readers: "parents", title: "Sports day", text: "On Thursday.", scope: "all", ...over, ...extra };
  for (const [k, v] of Object.entries(fields)) f.set(k, v);
  for (const id of gradeIds) f.append("gradeIds", id);
  for (const id of divisionIds) f.append("divisionIds", id);
  if (file) f.set("file", new File([new Uint8Array(file[0])], file[1]));
  return f;
};
const post = async (over: Over = {}, at = a.id) => code(await postCircularAction(at, undefined, form(over)));
/** Posts, and gives the new circular. */
async function posted(over: Over = {}) {
  const title = crypto.randomUUID();
  expect(await post({ ...over, title })).toBe("ok");
  const [row] = await db().select().from(circular).where(eq(circular.title, title));
  return row!;
}
const rowsOf = (circularId: string) =>
  db().select().from(circularAudience).where(eq(circularAudience.circularId, circularId));
const record = async (id: string, readers: "parents" | "teachers" = "parents") =>
  (await circularList(a.id, readers)).find((c) => c.id === id)!;
const save = async (id: string, over: Over = {}, seen?: string, readers: "parents" | "teachers" = "parents") => {
  const c = await record(id, readers);
  const extra = { seen: seen ?? circularStamp(c, c.audience), ...over.extra };
  return code(await saveCircularAction(id, form({ title: c.title, ...over, extra })));
};
const given = async (enrolmentId: string) => (await circularsOfEnrolment(enrolmentId)).map((c) => c.id);
const status = async (id: string) =>
  (await files.GET(new Request("http://localhost"), { params: Promise.resolve({ kind: "circular", id }) })).status;

describe("the database", () => {
  it("keeps the audience to the circular's institution and year and off a teachers' one, and never deletes", async () => {
    asCoordinator();
    const parents = await posted();
    const teachers = await posted({ readers: "teachers" });
    const audience = (c: typeof parents, over: Partial<typeof circularAudience.$inferInsert>) =>
      broken(
        withActor(SUPER, "test", (tx) =>
          tx.insert(circularAudience).values({
            circularId: c.id,
            institutionId: c.institutionId,
            academicYearId: c.academicYearId,
            readers: c.readers,
            gradeId: g7,
            ...over,
          }),
        ),
      );
    expect(await audience(parents, { gradeId: other })).toBe("circular_audience_grade_fk");
    expect(await audience(parents, { divisionId: theirs })).toBe("circular_audience_division_fk");
    expect(await audience(parents, { divisionId: later7 })).toBe("circular_audience_division_fk");
    expect(await audience(parents, { gradeId: g3, divisionId: one })).toBe("circular_audience_division_fk");
    expect(await audience(parents, { academicYearId: next })).toBe("circular_audience_circular_fk");
    expect(await audience(teachers, {})).toBe("circular_audience_parents");
    expect(await audience(teachers, { readers: "parents" })).toBe("circular_audience_circular_fk");
    const both = db().execute(sql`update circular set link = 'https://example.test',
      path = ${`${a.id}/${crypto.randomUUID()}.pdf`}, file_name = 'x.pdf' where id = ${parents.id}`);
    expect(await broken(both)).toBe("circular_file_or_link");
    await expect(db().delete(circular).where(eq(circular.id, parents.id))).rejects.toThrow();
  });
});

describe("posting", () => {
  it("is Academic from the coordinator and Management from an admin, in the year of the day", async () => {
    asCoordinator();
    const academic = await posted({ scope: "grades", gradeIds: [g7, g3] });
    expect([academic.sender, academic.academicYearId]).toEqual(["academic", now]);
    expect((await rowsOf(academic.id)).map((r) => r.gradeId).sort()).toEqual([g7, g3].sort());
    signIn(OFFICER, "institution_admin");
    expect((await posted()).sender).toBe("management");
    signIn(SUPER, "super_admin");
    const teachers = await posted({ readers: "teachers", scope: "grades", gradeIds: [g7] });
    expect(teachers.sender).toBe("management");
    expect(await rowsOf(teachers.id)).toEqual([]); // every teacher gets it
  });

  it("is in the next year while the day's year has no children in Raiz, so it reaches somebody", async () => {
    const c = await testBooks("TCC", null);
    try {
      await yearAt(c.id, { label: "Now", startDate: day(-100), endDate: day(200) });
      const following = await yearAt(c.id, { label: "Next", startDate: day(201), endDate: day(500) });
      const child = await pupil(c.id, "Hana Example", following);
      const klass = await division(c.id, "A", following);
      await place(child, klass);
      asCoordinator(c.id);
      expect(await post({ scope: "classes", divisionIds: [klass] }, c.id)).toBe("ok");
      const [row] = await circularList(c.id, "parents");
      expect(row!.academicYearId).toBe(following);
      expect(await given(child)).toEqual([row!.id]);
    } finally {
      await clean([c.id]);
    }
  });

  it("counts a new line in the text once, as the box does", async () => {
    asCoordinator();
    expect((await posted({ text: `${"a".repeat(4990)}\r\n`.padEnd(5001, "b") })).text).toHaveLength(5000);
  });

  it("refuses an empty choice and a grade or class that is not this institution's this year", async () => {
    asCoordinator();
    const before = (await circularList(a.id, "parents")).length;
    expect(await post({ scope: "grades" })).toBe("invalid");
    expect(await post({ scope: "classes", gradeIds: [g7] })).toBe("invalid");
    expect(await post({ scope: "" })).toBe("invalid");
    expect(await post({ scope: "grades", gradeIds: [g7, other] })).toBe("no_grade");
    expect(await post({ scope: "classes", divisionIds: [theirs] })).toBe("no_class");
    expect(await post({ scope: "classes", divisionIds: [later7] })).toBe("no_class");
    expect(await circularList(a.id, "parents")).toHaveLength(before);
  });

  it("refuses a file over 2 MB or of another kind, a file with a link, and keeps nothing", async () => {
    asCoordinator();
    const kept = store.size;
    const big = Buffer.concat([pdf, Buffer.alloc(2 * 1024 * 1024)]);
    expect(await post({ file: [big, "big.pdf"] })).toBe("too_large");
    expect(await post({ file: [Buffer.from("text"), "notes.txt"] })).toBe("not_a_document");
    expect(await post({ file: [pdf, "a.pdf"], link: "https://example.test/a" })).toBe("file_and_link");
    expect(await post({ file: [pdf, "a.pdf"], scope: "grades", gradeIds: [other] })).toBe("no_grade");
    expect(await post({ link: "javascript:alert(1)" })).toBe("invalid");
    expect(store.size).toBe(kept);
  });
});

describe("behind the switch", () => {
  it("changes the words, whom it is for and the attachment, and refuses a stale save", async () => {
    asCoordinator();
    const c = await posted({ scope: "classes", divisionIds: [one], file: [pdf, "first.pdf"] });
    const first = await record(c.id);
    const seen = circularStamp(first, first.audience);
    expect(await save(c.id, { link: "https://example.test/a" })).toBe("file_and_link");
    expect(await save(c.id, { scope: "classes" })).toBe("no_class");
    expect(await save(c.id, { scope: "grades", gradeIds: [g3], text: "Moved to Friday." })).toBe("ok");
    expect((await rowsOf(c.id)).map((r) => [r.gradeId, r.divisionId])).toEqual([[g3, null]]);
    expect((await record(c.id)).fileName).toBe("first.pdf");
    expect(await save(c.id, {}, seen)).toBe("stale");
    expect(await save(c.id, { link: "https://example.test/a", extra: { removeFile: "on" } })).toBe("ok");
    const now = await record(c.id);
    expect([now.path, now.link, now.audience]).toEqual([null, "https://example.test/a", []]);
    expect([now.sender, now.academicYearId]).toEqual([c.sender, c.academicYearId]);
  });

  it("keeps a class chosen earlier once it is removed", async () => {
    asCoordinator();
    const c = await posted({ scope: "classes", divisionIds: [two] });
    const remove = (at: Date | null) =>
      db().execute(
        sql`update division set removed_at = ${at?.toISOString() ?? null}, removed_by = ${at && SUPER} where id = ${two}`,
      );
    await remove(new Date());
    try {
      expect(await post({ scope: "classes", divisionIds: [two] })).toBe("no_class");
      expect(await save(c.id, { scope: "classes", divisionIds: [two], text: "Still on." })).toBe("ok");
    } finally {
      await remove(null);
    }
  });

  it("is not there for another institution's coordinator, nor for an unknown id", async () => {
    asCoordinator();
    const c = await posted();
    const full = await record(c.id);
    const fields = () => form({ extra: { seen: circularStamp(full, full.audience) } });
    expect(code(await unlockAction("circular", "circular", c.id))).toBe("ok");
    asCoordinator(b.id);
    expect(await post({}, a.id)).toBe("not_found");
    expect(code(await saveCircularAction(c.id, fields()))).toBe("not_found");
    expect(code(await withdrawCircularAction(c.id))).toBe("not_found");
    expect(code(await unlockAction("circular", "circular", c.id))).toBe("not_found");
    expect(code(await withdrawCircularAction(crypto.randomUUID()))).toBe("not_found");
    asNoor();
    expect(await post()).toBe("not_found");
    expect(code(await withdrawCircularAction(c.id))).toBe("not_found");
    expect((await record(c.id)).withdrawnAt).toBeNull();
  });
});

describe("who is given one", () => {
  it("is this year's grade or class, not next year's", async () => {
    asCoordinator();
    const grade = await posted({ scope: "grades", gradeIds: [g7] });
    const own = await posted({ scope: "classes", divisionIds: [one] });
    const another = await posted({ scope: "classes", divisionIds: [two] });
    const lower = await posted({ scope: "grades", gradeIds: [g3] });
    const all = await posted();
    const teachers = await posted({ readers: "teachers" });
    const mine = await given(aisha);
    for (const c of [grade, own, all]) expect(mine).toContain(c.id);
    for (const c of [another, lower, teachers]) expect(mine).not.toContain(c.id);
    expect(await given(yusuf)).toEqual([]); // next year's Grade 7
  });

  it("is nobody once withdrawn, the file included", async () => {
    asCoordinator();
    const parents = await posted({ file: [pdf, "a.pdf"] });
    const teachers = await posted({ readers: "teachers", file: [pdf, "b.pdf"] });
    const who = () => myCirculars(rolesUser(noor.userId)).then((m) => m!.rows.map((r) => r.id));
    expect(await who()).toContain(teachers.id);
    expect(await given(aisha)).toContain(parents.id);
    asNoor();
    expect([await status(teachers.id), await status(parents.id)]).toEqual([307, 404]);
    signIn(noor.userId, "teacher", b.id);
    expect(await status(teachers.id)).toBe(404);
    asCoordinator(b.id);
    expect(await status(teachers.id)).toBe(404);

    asCoordinator();
    for (const c of [parents, teachers]) expect(code(await withdrawCircularAction(c.id))).toBe("ok");
    expect(code(await withdrawCircularAction(parents.id))).toBe("stale");
    expect(await save(parents.id)).toBe("stale");
    expect(await who()).not.toContain(teachers.id);
    expect(await given(aisha)).not.toContain(parents.id);
    expect([await status(parents.id), await status(teachers.id)]).toEqual([307, 307]); // whoever posts keeps the record
    asNoor();
    expect(await status(teachers.id)).toBe(404);
    expect(code(await readCircularAction(teachers.id))).toBe("not_found");
  });

  it("stops at the day a child leaves", async () => {
    asCoordinator();
    const before = await posted();
    const after = await posted();
    const at = (id: string, days: number, time: string) =>
      db().execute(sql`update circular set posted_at = ${`${day(days)}T${time}:00+04:00`} where id = ${id}`);
    await at(before.id, -3, "23:30"); // late in the evening of the last day itself
    await at(after.id, -2, "00:30"); // half an hour into the next day, which in UTC is still the last one
    await db().execute(sql`update enrolment set status = 'withdrawn', status_reason = 'Moved away',
      status_effective_date = ${day(-3)} where id = ${aisha}`);
    const mine = await given(aisha);
    expect(mine).toContain(before.id);
    expect(mine).not.toContain(after.id);
  });
});

const rolesUser = (id: string) => ({ id, ...rolesFor("teacher", [a.id]) });
