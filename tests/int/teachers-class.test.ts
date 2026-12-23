import "./setup";
import { eq, inArray, sql } from "drizzle-orm";
import sharp from "sharp";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { SessionUser } from "@/lib/auth";
import type { Role } from "@/lib/authz";
import { today } from "@/lib/db/applications";
import { db } from "@/lib/db/client";
import {
  area,
  busPlace,
  document,
  enrolment,
  guardian,
  staffAccess,
  student,
  studentRemark,
  unlockEvent,
} from "@/lib/db/schema";
import { classStudent, studentRemarksOf } from "@/lib/db/teachers/student";
import { withActor } from "@/lib/db/with-actor";
import { readDocument } from "@/lib/documents/read";
import { remarksStamp } from "@/lib/workflows/teachers/remarks";
import { cleanBooks, pupil, SUPER, testBooks, yearAt, type TestBooks } from "./books";
import { broken, code, OFFICER } from "./forms";
import { addBus, addRoute, cleanRiders } from "./riders";
import { cleanStaff, dropLogins, teacherAt } from "./staff";
import { authUserFor, rolesFor } from "./users";
import { familyOf } from "./family";

// Stage 2 tasks 5.4 and 5.5: a student as the class teacher sees one, and the remarks about them (T7, gaps 10, 15).
// Storage is a map and the session stubbed; the actions, routes, workflows and database are real.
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
const { addStudentRemarkAction, saveStudentRemarksAction, unlockStudentRemarksAction } =
  await import("@/lib/actions/teachers");
const files = await import("@/app/api/teacher-files/[kind]/[id]/route");
const records = await import("@/app/api/record-documents/[kind]/[id]/[key]/route");
const documents = await import("@/app/api/documents/[id]/route");
const { NextRequest } = await import("next/server");

let a: TestBooks;
let b: TestBooks;
let aisha: string; // enrolment at a, this year
let studentId: string;
let theirRemark: string; // written at b, in an earlier year
let one: string; // Noor's class
let two: string; // Tariq's
let noor: { person: string; userId: string };
let tariq: { person: string; userId: string };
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
const place = (divisionId: string) =>
  withActor(SUPER, "test", (tx) =>
    tx.update(enrolment).set({ divisionId, status: "enrolled" }).where(eq(enrolment.id, aisha)),
  );
const teacherOf = (divisionId: string, person: string | null) =>
  db().execute(
    sql`update division set class_teacher_id = ${person}, class_teacher_since = ${person && today()} where id = ${divisionId}`,
  );

beforeAll(async () => {
  [a, b] = [await testBooks("TCA", null), await testBooks("TCB", null)];
  const year = await yearAt(a.id, { label: "Now", startDate: later(-100), endDate: later(200) });
  noor = await teacherAt("Noor Example", a.id);
  tariq = await teacherAt("Tariq Example", a.id);
  one = await division("A", year, noor.person);
  two = await division("B", year, tariq.person);
  aisha = await pupil(a.id, "Aisha Example", year);
  await place(one);
  [{ studentId }] = await db()
    .select({ studentId: enrolment.studentId })
    .from(enrolment)
    .where(eq(enrolment.id, aisha));
  await withActor(SUPER, "test", async (tx) => {
    await tx
      .update(student)
      .set({ passportDocPath: `students/${studentId}/passport.pdf`, healthAllergies: "Peanuts" })
      .where(eq(student.id, studentId));
    await tx.insert(guardian).values({
      familyId: await familyOf(studentId),
      relation: "father",
      fullName: "Imran Example",
      mobile: "+971500000101",
    });
  });
  // the same child's earlier year at the other institution, with a remark written there
  const old = await yearAt(b.id, { label: "Before", startDate: later(-500), endDate: later(-200) });
  const before = await pupil(b.id, "Other Example", old);
  await withActor(SUPER, "test", async (tx) => {
    const [made] = await tx.select().from(enrolment).where(eq(enrolment.id, before));
    await tx.update(enrolment).set({ studentId }).where(eq(enrolment.id, before));
    await tx.delete(student).where(eq(student.id, made.studentId));
    const [r] = await tx
      .insert(studentRemark)
      .values({
        enrolmentId: before,
        institutionId: b.id,
        academicYearId: made.academicYearId,
        kind: "remark",
        text: "Written at the other institution.",
        addedBy: SUPER,
      })
      .returning({ id: studentRemark.id });
    theirRemark = r.id;
  });
  jpg = await sharp({ create: { width: 40, height: 40, channels: 3, background: "#456" } })
    .jpeg()
    .toBuffer();
});
afterAll(async () => {
  await db()
    .delete(staffAccess)
    .where(inArray(staffAccess.institutionId, [a.id, b.id]));
  await dropLogins([noor.userId, tariq.userId]);
  await db().transaction(async (tx) => {
    await tx.execute(sql`set local session_replication_role = replica`); // none of these is ever deleted
    await tx.delete(studentRemark).where(inArray(studentRemark.institutionId, [a.id, b.id]));
    await tx.delete(unlockEvent).where(eq(unlockEvent.recordId, aisha));
  });
  await cleanStaff([a.id, b.id]);
  await cleanBooks([a.id, b.id]);
});

const signIn = (id: string, role: Role, at = a.id) => {
  session.user = { id, ...rolesFor(role, [at]), isActive: true, institutionIds: [at], fullName: "Test", email: null, employmentId: null } satisfies SessionUser; // prettier-ignore
};
const asNoor = () => signIn(noor.userId, "teacher");
const asTariq = () => signIn(tariq.userId, "teacher");
const asCoordinator = () => signIn(OFFICER, "academic_coordinator");

const form = (values: Record<string, string>, fileName?: string, key = "file") => {
  const f = new FormData();
  for (const [k, v] of Object.entries(values)) f.set(k, v);
  if (fileName) f.set(key, new File([new Uint8Array(jpg)], fileName));
  return f;
};
const add = async (divisionId: string, f: FormData, enrolmentId = aisha) =>
  code(await addStudentRemarkAction(divisionId, enrolmentId, undefined, f));
const list = () => studentRemarksOf(studentId, a.id);
const save = async (divisionId: string, values: Record<string, string>, seen?: string) =>
  code(
    await saveStudentRemarksAction(divisionId, aisha, form({ seen: seen ?? remarksStamp(await list()), ...values })),
  );
const status = async (id: string) =>
  (await files.GET(new Request("http://localhost"), { params: Promise.resolve({ kind: "student-remark", id }) }))
    .status;

describe("a student for the class teacher (T7)", () => {
  it("reads only these columns: no fee, payment, identity document, status reason or office note", async () => {
    const s = (await classStudent(one, aisha))!;
    expect(Object.keys(s).sort()).toEqual(
      [
        "admissionNo",
        "allergies",
        "areaName",
        "bus",
        "completedClass",
        "conditions",
        "divisionName",
        "dob",
        "email",
        "father",
        "gender",
        "gradeName",
        "hasPhoto",
        "institutionId",
        "medication",
        "mother",
        "name",
        "nationality",
        "notes",
        "previousSchool",
        "studentId",
        "transport",
        "villaDetails",
      ].sort(),
    );
    expect(s).toMatchObject({
      allergies: "Peanuts",
      father: { name: "Imran Example", mobile: "+971500000101" },
      mother: null,
    });
  });

  it("has the Bus line of today: the bus and the route, Not assigned, or nothing (R0)", async () => {
    const line = async () => (await classStudent(one, aisha))!.bus;
    const set = (values: Partial<typeof enrolment.$inferInsert>) =>
      withActor(SUPER, "test", (tx) => tx.update(enrolment).set(values).where(eq(enrolment.id, aisha)));
    expect(await line()).toBeNull(); // no transport
    const [{ areaId }] = await db().select({ areaId: area.id }).from(area).where(eq(area.institutionId, a.id));
    await set({ transportOptIn: true, areaId });
    expect(await line()).toBe("Not assigned");

    const busId = await addBus([a.id], { number: "Bus 1" });
    const now = await addRoute(a.id, busId, [areaId], { name: "Baniyas" });
    const coming = await addRoute(a.id, busId, [areaId], { name: "Later", trip: 2 });
    const [{ yearId }] = await db()
      .select({ yearId: enrolment.academicYearId })
      .from(enrolment)
      .where(eq(enrolment.id, aisha));
    const placeOn = (routeId: string, position: number, firstDay: string, lastDay?: string) =>
      db().insert(busPlace).values({ enrolmentId: aisha, institutionId: a.id, academicYearId: yearId, routeId, areaId, position, firstDay, lastDay, addedBy: SUPER }); // prettier-ignore
    await placeOn(coming, 1, later(30));
    expect(await line()).toBe("Bus 1, Later route, second trip"); // the one to come, as on R3
    await placeOn(now, 1, later(-10), later(29));
    expect(await line()).toBe("Bus 1, Baniyas route"); // a coming change does not show early

    await set({ transportUntil: later(-1) });
    expect(await line()).toBeNull(); // stopped
    await set({ transportOptIn: false, transportUntil: null });
    await cleanRiders([a.id]);
  });

  it("refuses a child of another class", async () => {
    expect(await classStudent(two, aisha)).toBeNull();
    asTariq();
    expect(await add(two, form({ kind: "remark", text: "Not mine." }))).toBe("not_found");
    expect(await add(one, form({ kind: "remark", text: "Not mine." }))).toBe("not_found");
    expect(code(await unlockStudentRemarksAction(two, aisha))).toBe("not_found");
    expect(await list()).toEqual([]);
  });

  it("gets a teacher no document of the child", async () => {
    const [doc] = await withActor(SUPER, "test", (tx) =>
      tx
        .insert(document)
        .values({
          enrolmentId: aisha,
          kind: "id_card",
          version: 1,
          snapshot: {},
          contentHash: "x",
          templateVersion: "1",
          reason: "allocation",
        })
        .returning({ id: document.id }),
    );
    expect(await readDocument(authUserFor(OFFICER, "admission_officer", a.id), doc.id)).not.toBeNull();
    const record = async () =>
      (
        await records.GET(new Request("http://localhost"), {
          params: Promise.resolve({ kind: "enrolment", id: aisha, key: "passport" }),
        })
      ).status;
    signIn(OFFICER, "admission_officer");
    expect(await record()).toBe(307);
    asNoor();
    expect(await record()).toBe(404);
    const served = await documents.GET(new NextRequest("http://localhost"), {
      params: Promise.resolve({ id: doc.id }),
    });
    expect(served.status).toBe(404);
  });
});

describe("remarks about a student (T7)", () => {
  it("are written by the class teacher, with a file, and lists none of the other institution's", async () => {
    asNoor();
    expect(await add("nope", form({ kind: "remark", text: "x" }))).toBe("not_found");
    expect(await add(one, form({ kind: "remark", text: " " }))).toBe("invalid");
    expect(await add(one, form({ kind: "appreciation", text: "Read a whole story." }, "story.jpg"))).toBe("ok");
    const [r, ...rest] = await list();
    expect(rest).toEqual([]);
    expect(r).toMatchObject({ kind: "appreciation", addedBy: "Noor Example", fileName: "story.jpg" });
    expect(store.has(`teachers/${r.path}`)).toBe(true);
    expect((await studentRemarksOf(studentId, b.id)).map((x) => x.id)).toEqual([theirRemark]);
    expect(code(await unlockStudentRemarksAction(one, aisha))).toBe("ok");
    expect(
      await db().select({ section: unlockEvent.section }).from(unlockEvent).where(eq(unlockEvent.recordId, aisha)),
    ).toEqual([{ section: "student_remarks" }]);
  });

  it("are read, and never written, by the coordinator who covers the class", async () => {
    await teacherOf(one, null);
    try {
      const [r] = await list();
      asCoordinator();
      expect(await status(r.id)).toBe(307);
      const kept = store.size;
      expect(await add(one, form({ kind: "remark", text: "Cover." }, "cover.jpg"))).toBe("not_found");
      expect(await save(one, { [`text.${r.id}`]: "Cover." })).toBe("not_found");
      expect(code(await unlockStudentRemarksAction(one, aisha))).toBe("not_found");
      expect(store.size).toBe(kept);
      expect(await list()).toHaveLength(1);
    } finally {
      await teacherOf(one, noor.person);
    }
  });

  it("serves a file to those who may open a page that shows it", async () => {
    const [r] = await list();
    const answers: [() => void, number][] = [
      [asNoor, 307],
      [asCoordinator, 307],
      [() => signIn(OFFICER, "admission_officer"), 307],
      [() => signIn(OFFICER, "admission_officer", b.id), 404],
      [asTariq, 404],
      [() => signIn(noor.userId, "teacher", b.id), 404],
      [() => signIn(OFFICER, "accountant"), 404],
      [() => signIn(OFFICER, "hr"), 404],
    ];
    for (const [who, expected] of answers) {
      who();
      expect(await status(r.id), JSON.stringify(session.user)).toBe(expected);
    }
    // withdrawn with the day still to come, today included: still their teacher's (stage 4, gap 20)
    const leaves = (day: string) =>
      withActor(SUPER, "test", (tx) =>
        tx
          .update(enrolment)
          .set({ status: "withdrawn", statusReason: "Moved abroad", statusEffectiveDate: day })
          .where(eq(enrolment.id, aisha)),
      );
    await leaves(today());
    asNoor();
    expect(await status(r.id)).toBe(307);
    expect(await classStudent(one, aisha)).not.toBeNull();
    // the child has left: the office still opens it, their last teacher does not
    await leaves(later(-1));
    expect(await classStudent(one, aisha)).toBeNull();
    signIn(OFFICER, "admission_officer");
    expect(await status(r.id)).toBe(307);
    asNoor();
    expect(await status(r.id)).toBe(404);
    await place(one);
  });

  it("go with the child to the new class teacher, who may correct and remove them", async () => {
    await place(two);
    const [before] = await list();
    asNoor();
    expect(await save(one, { [`text.${before.id}`]: "Too late." })).toBe("not_found");
    expect(await save(two, { [`text.${before.id}`]: "Too late." })).toBe("not_found");
    expect(await status(before.id)).toBe(404);

    asTariq();
    expect(await status(before.id)).toBe(307);
    expect(await save(two, { [`text.${before.id}`]: "Well read." }, "old")).toBe("stale");
    const files = store.size; // a replacement stored for a save that does not happen is removed again
    const late = form({ seen: "old", [`text.${before.id}`]: "Well read." }, "late.jpg", `file.${before.id}`);
    expect(code(await saveStudentRemarksAction(two, aisha, late))).toBe("stale");
    expect(store.size).toBe(files);
    const seen = remarksStamp(await list());
    const replaced = form({ seen, [`text.${before.id}`]: "Well read." }, "new.jpg", `file.${before.id}`);
    expect(code(await saveStudentRemarksAction(two, aisha, replaced))).toBe("ok");
    const [after] = await list();
    expect(after).toMatchObject({ id: before.id, text: "Well read.", fileName: "new.jpg", addedBy: "Noor Example" });
    expect(store.has(`teachers/${before.path}`)).toBe(true);

    expect(await save(two, { [`gone.${before.id}`]: "on" })).toBe("ok");
    expect(await list()).toEqual([]);
    expect(await status(before.id)).toBe(404);
    const [kept] = await db().select().from(studentRemark).where(eq(studentRemark.id, before.id));
    expect(kept).toMatchObject({ text: "Well read.", removedBy: tariq.userId });
  });

  it("are tied to the enrolment's own institution and year, and never deleted", async () => {
    const [e] = await db().select().from(enrolment).where(eq(enrolment.id, aisha));
    const row = {
      enrolmentId: aisha,
      institutionId: a.id,
      academicYearId: e.academicYearId,
      kind: "remark" as const,
      text: "x",
      addedBy: SUPER,
    };
    const insert = (over: object) =>
      withActor(SUPER, "test", (tx) => tx.insert(studentRemark).values({ ...row, ...over }));
    const [other] = await db().select().from(studentRemark).where(eq(studentRemark.id, theirRemark));
    expect(await broken(insert({ institutionId: b.id }))).toBe("student_remark_enrolment_fk");
    expect(await broken(insert({ academicYearId: other.academicYearId }))).toBe("student_remark_enrolment_fk");
    const gone = withActor(SUPER, "test", (tx) => tx.delete(studentRemark).where(eq(studentRemark.id, theirRemark)));
    await expect(gone).rejects.toThrow();
  });
});
