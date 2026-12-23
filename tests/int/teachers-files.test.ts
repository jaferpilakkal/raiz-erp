import "./setup";
import { and, eq, inArray, isNull, sql } from "drizzle-orm";
import { PDFDocument } from "pdf-lib";
import sharp from "sharp";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { SessionUser } from "@/lib/auth";
import type { Role } from "@/lib/authz";
import { today } from "@/lib/db/applications";
import { db } from "@/lib/db/client";
import { divisionTimetable, emailSend, enrolment, reportCard, staffAccess } from "@/lib/db/schema";
import { classReportCards, reportCardsOf, timetableOf } from "@/lib/db/teachers/class-files";
import { withActor } from "@/lib/db/with-actor";
import { useTransport } from "@/lib/email/mailer";
import { cleanBooks, pupil, SUPER, testBooks, yearAt, type TestBooks } from "./books";
import { broken, code, OFFICER } from "./forms";
import { cleanStaff, dropLogins, teacherAt } from "./staff";
import { rolesFor } from "./users";

// Stage 2 task 7.1: report cards and the timetable (T10, decision 8, gap 15). Storage is a map and the session stubbed;
// the actions, the route, the workflows and the database are real.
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
const { uploadReportCardAction, uploadTimetableAction } = await import("@/lib/actions/class-files");
const files = await import("@/app/api/teacher-files/[kind]/[id]/route");

let a: TestBooks;
let b: TestBooks;
let aisha: string; // Noor's class
let yusuf: string; // Tariq's
let one: string; // Noor's class
let two: string; // Tariq's
let noor: { person: string; userId: string };
let tariq: { person: string; userId: string };
let pdf: Buffer;
let jpg: Buffer;

const later = (days: number) => new Date(Date.parse(today()) + days * 864e5).toISOString().slice(0, 10);

async function division(name: string, yearId: string, teacher: string) {
  const [made] = await withActor(SUPER, "test", (tx) =>
    tx.execute<{ id: string }>(sql`
      insert into division (institution_id, academic_year_id, program_id, grade_id, name, capacity, class_teacher_id, class_teacher_since)
      select ${a.id}, ${yearId}, program_id, id, ${name}, 20, ${teacher}, ${today()} from grade
      where institution_id = ${a.id} and name = 'GRADE-7' returning id`),
  );
  return made.id;
}
const place = (enrolmentId: string, divisionId: string) =>
  withActor(SUPER, "test", (tx) =>
    tx.update(enrolment).set({ divisionId, status: "enrolled" }).where(eq(enrolment.id, enrolmentId)),
  );
const teacherOf = (divisionId: string, person: string | null) =>
  db().execute(
    sql`update division set class_teacher_id = ${person}, class_teacher_since = ${person && today()} where id = ${divisionId}`,
  );

beforeAll(async () => {
  [a, b] = [await testBooks("TFA", null), await testBooks("TFB", null)];
  const year = await yearAt(a.id, { label: "Now", startDate: later(-100), endDate: later(200) });
  noor = await teacherAt("Noor Example", a.id);
  tariq = await teacherAt("Tariq Example", a.id);
  one = await division("A", year, noor.person);
  two = await division("B", year, tariq.person);
  aisha = await pupil(a.id, "Aisha Example", year);
  yusuf = await pupil(a.id, "Yusuf Example", year);
  await place(aisha, one);
  await place(yusuf, two);
  const doc = await PDFDocument.create();
  doc.addPage();
  pdf = Buffer.from(await doc.save());
  jpg = await sharp({ create: { width: 40, height: 40, channels: 3, background: "#456" } })
    .jpeg()
    .toBuffer();
});
// what a beforeAll that failed half way left is removed too
afterAll(async () => {
  const at = [a?.id, b?.id].filter((id) => id !== undefined);
  if (!at.length) return;
  await db().delete(staffAccess).where(inArray(staffAccess.institutionId, at));
  await dropLogins([noor?.userId, tariq?.userId].filter((id) => id !== undefined));
  await db().transaction(async (tx) => {
    await tx.execute(sql`set local session_replication_role = replica`); // neither is ever deleted
    await tx.delete(reportCard).where(inArray(reportCard.institutionId, at));
    await tx.delete(divisionTimetable).where(inArray(divisionTimetable.institutionId, at));
  });
  await cleanStaff(at);
  await cleanBooks(at);
});

const signIn = (id: string, role: Role, at = a.id) => {
  session.user = { id, ...rolesFor(role, [at]), isActive: true, institutionIds: [at], fullName: "Test", email: null, employmentId: null } satisfies SessionUser; // prettier-ignore
};
const asNoor = () => signIn(noor.userId, "teacher");
const asTariq = () => signIn(tariq.userId, "teacher");
const asCoordinator = () => signIn(OFFICER, "academic_coordinator");

const form = (bytes?: Buffer, name = "card.pdf") => {
  const f = new FormData();
  if (bytes) f.set("file", new File([new Uint8Array(bytes)], name));
  return f;
};
const card = async (f: FormData, { divisionId = one, enrolmentId = aisha, term = 1 } = {}) =>
  code(await uploadReportCardAction(divisionId, enrolmentId, term, undefined, f));
const timetable = async (f: FormData, divisionId = one) => code(await uploadTimetableAction(divisionId, undefined, f));
const status = async (kind: "report-card" | "timetable", id: string) =>
  (await files.GET(new Request("http://localhost"), { params: Promise.resolve({ kind, id }) })).status;
const cards = () => db().select().from(reportCard).where(eq(reportCard.enrolmentId, aisha));
const timetables = () => db().select().from(divisionTimetable).where(eq(divisionTimetable.divisionId, one));
const newestCard = async () => (await reportCardsOf(aisha))[0]!.id;

describe("what may be uploaded", () => {
  it("is a PDF for a report card and under 2 MB, or nothing is stored", async () => {
    asNoor();
    expect(await card(form(jpg, "card.jpg"))).toBe("not_pdf");
    expect(await card(form(jpg, "card.pdf"))).toBe("not_pdf");
    expect(await card(form(Buffer.from("%PDF-1.7 nothing else"), "card.pdf"))).toBe("not_pdf");
    const big = Buffer.concat([pdf, Buffer.alloc(2 * 1024 * 1024)]);
    expect(await card(form(big))).toBe("too_large");
    expect(await timetable(form(big, "table.pdf"))).toBe("too_large");
    expect(await timetable(form(Buffer.from("text"), "table.txt"))).toBe("not_a_document");
    expect(await card(form())).toBe("invalid");
    expect(await card(form(pdf), { term: 4 })).toBe("invalid");
    expect(store.size).toBe(0);
    expect(await cards()).toEqual([]);
    expect(await timetables()).toEqual([]);
  });
});

describe("Replace", () => {
  it("keeps the old row and file, and only the newest is shown and served", async () => {
    asNoor();
    expect(await card(form(pdf, "first.pdf"))).toBe("ok");
    const first = await newestCard();
    expect(await status("report-card", first)).toBe(307);
    expect(await card(form(pdf, "second.pdf"))).toBe("ok");
    expect(await card(form(pdf, "term2.pdf"), { term: 2 })).toBe("ok");

    const rows = (await cards()).filter((r) => r.term === 1);
    expect(rows.map((r) => [r.fileName, r.replacedBy]).sort()).toEqual([
      ["first.pdf", noor.userId],
      ["second.pdf", null],
    ]);
    for (const r of rows) expect(store.has(`teachers/${r.path}`)).toBe(true);
    expect((await reportCardsOf(aisha)).map((r) => [r.term, r.fileName])).toEqual([
      [1, "second.pdf"],
      [2, "term2.pdf"],
    ]);
    expect([...(await classReportCards(one, 1)).keys()]).toEqual([aisha]);
    expect((await classReportCards(two, 1)).size).toBe(0);
    expect(await status("report-card", first)).toBe(404);
    expect(await status("report-card", await newestCard())).toBe(307);

    expect(await timetable(form(jpg, "old.jpg"))).toBe("ok");
    const old = (await timetableOf(one))!.id;
    expect(await timetable(form(pdf, "new.pdf"))).toBe("ok");
    expect((await timetableOf(one))!.fileName).toBe("new.pdf");
    const kept = await timetables();
    expect(kept).toHaveLength(2);
    for (const r of kept) expect(store.has(`teachers/${r.path}`)).toBe(true);
    expect(await status("timetable", old)).toBe(404);
    expect(await status("timetable", (await timetableOf(one))!.id)).toBe(307);
  });

  it("twice at once leaves one newest of each", async () => {
    asNoor();
    const before = (await cards()).length;
    const both = await Promise.all([
      card(form(pdf, "x.pdf"), { term: 3 }),
      card(form(pdf, "y.pdf"), { term: 3 }),
      timetable(form(pdf, "x.pdf")),
      timetable(form(pdf, "y.pdf")),
    ]);
    expect(both).toEqual(["ok", "ok", "ok", "ok"]);
    expect(await cards()).toHaveLength(before + 2);
    const live = await db()
      .select()
      .from(reportCard)
      .where(and(eq(reportCard.enrolmentId, aisha), eq(reportCard.term, 3), isNull(reportCard.replacedAt)));
    expect(live).toHaveLength(1);
    expect((await timetables()).filter((r) => !r.replacedAt)).toHaveLength(1);
  });
});

describe("who", () => {
  it("uploads is the class teacher, for a child of the class", async () => {
    const kept = store.size;
    asNoor();
    expect(await card(form(pdf), { enrolmentId: yusuf })).toBe("not_found");
    asTariq();
    expect(await card(form(pdf))).toBe("not_found");
    expect(await card(form(pdf), { divisionId: two })).toBe("not_found");
    expect(await timetable(form(pdf))).toBe("not_found");
    expect(store.size).toBe(kept);
  });

  it("reads is whoever has the class, and for a report card the office of its institution", async () => {
    const [c, t] = [await newestCard(), (await timetableOf(one))!.id];
    const answers: [() => void, number, number][] = [
      [asNoor, 307, 307],
      [asTariq, 404, 404],
      [asCoordinator, 307, 404], // no cover while the teacher is in: the card as the student's page, not the class
      [() => signIn(OFFICER, "admission_officer"), 307, 404],
      [() => signIn(OFFICER, "admission_officer", b.id), 404, 404],
      [() => signIn(noor.userId, "teacher", b.id), 404, 404],
      [() => signIn(OFFICER, "accountant"), 404, 404],
    ];
    for (const [who, forCard, forTable] of answers) {
      who();
      expect([await status("report-card", c), await status("timetable", t)], JSON.stringify(session.user)).toEqual([
        forCard,
        forTable,
      ]);
    }
  });

  it("opens a report card for the office after the child has left, and no longer for the teacher", async () => {
    const c = await newestCard();
    const as = (status: "withdrawn" | "completed" | "enrolled", day = today()) =>
      withActor(SUPER, "test", (tx) =>
        tx
          .update(enrolment)
          .set({ status, statusReason: "Moved abroad", statusEffectiveDate: day })
          .where(eq(enrolment.id, aisha)),
      );
    try {
      // until the day itself, the teacher's still (stage 4, gap 20)
      for (const ended of ["withdrawn", "completed"] as const) {
        await as(ended);
        asNoor();
        expect(await status("report-card", c)).toBe(307);
        expect([...(await classReportCards(one, 1)).keys()]).toEqual([aisha]);
      }
      expect(await card(form(pdf, "leaving.pdf"), { term: 2 })).toBe("ok");
      await as("withdrawn", later(-1));
      expect((await classReportCards(one, 1)).size).toBe(0);
      expect(await card(form(pdf), { term: 2 })).toBe("not_found");
      signIn(OFFICER, "admission_officer");
      expect(await status("report-card", c)).toBe(307);
      asNoor();
      expect(await status("report-card", c)).toBe(404);
    } finally {
      await as("enrolled");
    }
  });

  it("covers the class reads both and uploads neither", async () => {
    await teacherOf(one, null);
    try {
      asCoordinator();
      expect(await status("report-card", await newestCard())).toBe(307);
      expect(await status("timetable", (await timetableOf(one))!.id)).toBe(307);
      const kept = store.size;
      expect(await card(form(pdf))).toBe("not_found");
      expect(await timetable(form(pdf))).toBe("not_found");
      expect(store.size).toBe(kept);
    } finally {
      await teacherOf(one, noor.person);
    }
  });
});

describe("the database", () => {
  it("never deletes a row, and ties each to its own institution and a term of three", async () => {
    const [e] = await db().select().from(enrolment).where(eq(enrolment.id, yusuf));
    const path = (at: string) => `${at}/${crypto.randomUUID()}.pdf`;
    const insertCard = (at: string, term: number) =>
      withActor(SUPER, "test", (tx) =>
        tx.insert(reportCard).values({
          enrolmentId: yusuf, // with no card yet, so no other rule answers first
          institutionId: at,
          academicYearId: e.academicYearId,
          term,
          path: path(at),
          fileName: "x.pdf",
          uploadedBy: SUPER,
        }),
      );
    expect(await broken(insertCard(b.id, 2))).toBe("report_card_enrolment_fk");
    expect(await broken(insertCard(a.id, 4))).toBe("report_card_term");
    const table = withActor(SUPER, "test", (tx) =>
      tx
        .insert(divisionTimetable)
        .values({ institutionId: b.id, divisionId: two, path: path(b.id), fileName: "x.pdf", uploadedBy: SUPER }),
    );
    expect(await broken(table)).toBe("division_timetable_division_fk");
    const gone = [
      () => withActor(SUPER, "test", (tx) => tx.delete(reportCard).where(eq(reportCard.enrolmentId, aisha))),
      () => withActor(SUPER, "test", (tx) => tx.delete(divisionTimetable).where(eq(divisionTimetable.divisionId, one))),
    ];
    for (const d of gone) await expect(d()).rejects.toThrow();
  });
});

describe("a new report card", () => {
  it("sends no mail", async () => {
    const taken: unknown[] = [];
    useTransport({ sendMail: async (m: object) => void taken.push(m) });
    try {
      const sent = () => db().$count(emailSend);
      const before = await sent();
      asNoor();
      expect(await card(form(pdf), { term: 3 })).toBe("ok");
      expect([taken, await sent()]).toEqual([[], before]);
    } finally {
      useTransport(null);
    }
  });
});
