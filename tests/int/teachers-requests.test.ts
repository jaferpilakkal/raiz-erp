import "./setup";
import { asc, eq, inArray, sql } from "drizzle-orm";
import sharp from "sharp";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { SessionUser } from "@/lib/auth";
import type { Role } from "@/lib/authz";
import { db } from "@/lib/db/client";
import {
  enrolment,
  feeChangeNote,
  holiday,
  leaveRequest,
  staffAccess,
  studentAbsence,
  type leaveRequestOutcome,
} from "@/lib/db/schema";
import { absencesOf } from "@/lib/db/teachers/absences";
import { leaveRequests, pendingLeaveRequests, waitingIn } from "@/lib/db/teachers/requests";
import { withActor } from "@/lib/db/with-actor";
import { changeStatusInput } from "@/lib/validators/students";
import { askLeaveInput } from "@/lib/validators/teachers";
import { changeStatus } from "@/lib/workflows/students";
import { answerRequest, askLeave, takeBackRequest } from "@/lib/workflows/teachers/requests";
import { cleanBooks, pupil, SUPER, testBooks, yearAt, type TestBooks } from "./books";
import { code, OFFICER } from "./forms";
import { cleanStaff, dropLogins, teacherAt } from "./staff";
import { rolesFor } from "./users";

// Stage 2 task 6.6: asking and answering leave (T8, decision 7, gap 17). The day is a Monday of the test year;
// storage is a map, the session and the mail's scheduling stubbed; the workflows and the database are real.
const DAY = "2027-10-25";
const store = vi.hoisted(() => new Map<string, Buffer>());
const session = vi.hoisted(() => ({ user: null as unknown }));
const mailed = vi.hoisted(() => [] as unknown[]);
vi.mock("@/lib/db/applications", async (real) => ({
  ...(await real<typeof import("@/lib/db/applications")>()),
  today: () => "2027-10-25",
}));
vi.mock("@/lib/auth", () => ({ requireUser: async () => session.user, getUser: async () => session.user }));
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));
vi.mock("@/lib/email/after", () => ({ emailAfter: (job: unknown) => void mailed.push(job) }));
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
        download: async () => ({ data: null, error: new Error("none") }),
      }),
    },
  }),
}));
const { answerRequestAction } = await import("@/lib/actions/leave-requests");
const files = await import("@/app/api/teacher-files/[kind]/[id]/route");

let a: TestBooks;
let b: TestBooks;
let year: string;
let one: string; // Noor's class
let two: string; // Tariq's
let noor: { person: string; userId: string };
let tariq: { person: string; userId: string };
let jpg: Buffer;

const signedIn = (id: string, role: Role, at = a.id): SessionUser => ({ id, ...rolesFor(role, [at]), isActive: true, institutionIds: [at], fullName: "Test", email: null, employmentId: null }); // prettier-ignore
const asNoor = () => signedIn(noor.userId, "teacher");
const asTariq = () => signedIn(tariq.userId, "teacher");
const asCoordinator = () => signedIn(OFFICER, "academic_coordinator");

async function division(name: string, teacher: string) {
  const [made] = await withActor(SUPER, "test", (tx) =>
    tx.execute<{ id: string }>(sql`
      insert into division (institution_id, academic_year_id, program_id, grade_id, name, capacity, class_teacher_id, class_teacher_since)
      select ${a.id}, ${year}, program_id, id, ${name}, 20, ${teacher}, ${DAY} from grade
      where institution_id = ${a.id} and name = 'GRADE-7' returning id`),
  );
  return made!.id;
}
const place = (enrolmentId: string, divisionId: string) =>
  withActor(SUPER, "test", (tx) =>
    tx.update(enrolment).set({ divisionId, status: "enrolled" }).where(eq(enrolment.id, enrolmentId)),
  );
const teacherOf = (divisionId: string, person: string | null) =>
  db().execute(
    sql`update division set class_teacher_id = ${person}, class_teacher_since = ${person && DAY} where id = ${divisionId}`,
  );
/** A child of Noor's class unless another is given: the enrolment's id. */
async function child(name: string, divisionId = one) {
  const id = await pupil(a.id, name, year);
  await place(id, divisionId);
  return id;
}

const file = () => ({ name: "doctor-note.jpg", bytes: jpg });
const ask = async (enrolmentId: string, from: string, to = from, over: { length?: string; file?: boolean } = {}) =>
  askLeave(
    SUPER,
    askLeaveInput.parse({ enrolmentId, length: over.length ?? "days", from, to, reason: "Family travel" }),
    over.file ? file() : null,
  );
/** Asks and returns the request's id. */
async function asked(enrolmentId: string, from: string, to = from, over: Parameters<typeof ask>[3] = {}) {
  expect(code(await ask(enrolmentId, from, to, over))).toBe("ok");
  const rows = await requestsOf(enrolmentId);
  return rows.at(-1)!.id;
}
const requestsOf = (enrolmentId: string) =>
  db().select().from(leaveRequest).where(eq(leaveRequest.enrolmentId, enrolmentId)).orderBy(asc(leaveRequest.askedAt));
const absencesRows = (enrolmentId: string) =>
  db()
    .select()
    .from(studentAbsence)
    .where(eq(studentAbsence.enrolmentId, enrolmentId))
    .orderBy(asc(studentAbsence.day));
const approve = async (who: SessionUser, requestId: string) =>
  code(await answerRequest(who, { requestId, answer: "approve" }));
const form = (values: Record<string, string> = {}) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(values)) f.set(k, v);
  return f;
};
const seen = async (who: SessionUser) => {
  const r = await leaveRequests(who, DAY);
  return { waiting: r.waiting.map((x) => x.id), answered: r.answered.map((x) => x.id) };
};
const outcomeOf = async (enrolmentId: string) =>
  (await requestsOf(enrolmentId)).map((r) => r.outcome as (typeof leaveRequestOutcome.enumValues)[number] | null);

beforeAll(async () => {
  [a, b] = [await testBooks("TLR", null), await testBooks("TLS", null)];
  year = await yearAt(a.id);
  noor = await teacherAt("Noor Example", a.id);
  tariq = await teacherAt("Tariq Example", a.id);
  one = await division("A", noor.person);
  two = await division("B", tariq.person);
  jpg = await sharp({ create: { width: 40, height: 40, channels: 3, background: "#456" } })
    .jpeg()
    .toBuffer();
});
beforeEach(() => {
  mailed.length = 0;
});
afterAll(async () => {
  await db()
    .delete(staffAccess)
    .where(inArray(staffAccess.institutionId, [a.id, b.id]));
  await dropLogins([noor.userId, tariq.userId]);
  await db().transaction(async (tx) => {
    await tx.execute(sql`set local session_replication_role = replica`); // neither is ever deleted
    await tx.delete(studentAbsence).where(eq(studentAbsence.institutionId, a.id));
    await tx.delete(leaveRequest).where(eq(leaveRequest.institutionId, a.id));
    const mine = tx.select({ id: enrolment.id }).from(enrolment).where(eq(enrolment.institutionId, a.id));
    await tx.delete(feeChangeNote).where(inArray(feeChangeNote.enrolmentId, mine));
  });
  await cleanStaff([a.id, b.id]);
  await cleanBooks([a.id, b.id]);
});

describe("asking for leave (decision 14)", () => {
  it("keeps the file, allows days that have passed, and refuses days outside the year or without school", async () => {
    const id = await child("Ask Example");
    const request = await asked(id, "2027-10-18", "2027-10-19", { file: true });
    const [r] = await requestsOf(id);
    expect(r).toMatchObject({ id: request, halfDay: false, fileName: "doctor-note.jpg", askedBy: SUPER });
    expect(store.has(`teachers/${r!.path}`)).toBe(true);

    const kept = store.size; // a file stored for a request that is not saved is removed again
    expect(code(await ask(id, "2027-10-23", "2027-10-24", { file: true }))).toBe("no_school_day");
    expect(code(await ask(id, "2027-03-29", "2027-04-02", { file: true }))).toBe("outside_year");
    expect(store.size).toBe(kept);
    expect(await requestsOf(id)).toHaveLength(1);
  });

  it("is refused for a child who has left, and closed for one who leaves while it waits (gap 17)", async () => {
    const id = await child("Left Example");
    const request = await asked(id, "2027-11-01");
    const before = await waitingIn(one);
    const [{ version }] = await db().select({ version: enrolment.version }).from(enrolment).where(eq(enrolment.id, id));
    const withdraw = changeStatusInput.parse({ id, version, status: "withdrawn", effectiveDate: DAY, reason: "Moved" });
    expect(code(await changeStatus(SUPER, withdraw))).toBe("ok");

    expect(await outcomeOf(id)).toEqual(["closed"]);
    expect(await waitingIn(one)).toBe(before - 1);
    expect(await approve(asNoor(), request)).toBe("ended");
    expect((await seen(asNoor())).answered).toContain(request);
    expect(await absencesRows(id)).toEqual([]);
    expect(await ask(id, "2027-11-02")).toEqual({
      ok: false,
      error: { code: "left", message: "No leave can be asked for a child who has left." },
    });
  });
});

describe("answering (T8)", () => {
  it("records every weekday of an approved leave; a holiday is left out when it is read", async () => {
    const id = await child("Holiday Example");
    const [h] = await withActor(SUPER, "test", (tx) =>
      tx
        .insert(holiday)
        .values({ institutionId: a.id, name: "Example day", fromDate: "2027-10-20", toDate: "2027-10-20" })
        .returning({ id: holiday.id }),
    );
    // Friday to the next Friday, a weekend inside
    const request = await asked(id, "2027-10-15", "2027-10-22");
    const row = (await leaveRequests(asNoor(), DAY)).waiting.find((r) => r.id === request)!;
    expect(row).toMatchObject({ days: 5, label: "Grade 7 A" });
    expect(await approve(asNoor(), request)).toBe("ok");

    const rows = await absencesRows(id);
    expect(rows.map((r) => r.day.slice(8))).toEqual(["15", "18", "19", "20", "21", "22"]);
    expect(rows.every((r) => r.requestId === request && r.reason === "Family travel" && !r.halfDay)).toBe(true);
    expect((await absencesOf(id, a.id, DAY)).figures).toEqual({ away: 5, approved: 5, without: 0 });
    await withActor(SUPER, "test", (tx) =>
      tx.update(holiday).set({ removedAt: new Date() }).where(eq(holiday.id, h!.id)),
    );
    expect((await absencesOf(id, a.id, DAY)).figures.away).toBe(6);
    expect((await requestsOf(id))[0]).toMatchObject({
      outcome: "approved",
      answeredBy: noor.userId,
      answerReason: null,
    });
  });

  it("turns an absence already recorded into an approved one, and leaves another request's", async () => {
    const id = await child("Recorded Example");
    const [e] = await db().select().from(enrolment).where(eq(enrolment.id, id));
    const at = { enrolmentId: id, institutionId: a.id, academicYearId: e!.academicYearId, recordedBy: SUPER };
    await withActor(SUPER, "test", (tx) =>
      tx.insert(studentAbsence).values([
        { ...at, day: "2027-10-21" },
        { ...at, day: "2027-10-22", reason: "Fever" },
      ]),
    );
    const first = await asked(id, "2027-10-21", "2027-10-25");
    expect(await approve(asNoor(), first)).toBe("ok");
    const second = await asked(id, "2027-10-25", "2027-10-26");
    expect(await approve(asNoor(), second)).toBe("ok");
    expect((await absencesRows(id)).map((r) => [r.day.slice(8), r.requestId, r.reason])).toEqual([
      ["21", first, "Family travel"],
      ["22", first, "Fever"],
      ["25", first, "Family travel"],
      ["26", second, "Family travel"],
    ]);
  });

  it("leaves a whole day away without leave when leave was asked for half of it", async () => {
    const [whole, part] = [await child("Whole Example"), await child("Part Example")];
    const [{ academicYearId }] = await db().select().from(enrolment).where(eq(enrolment.id, whole));
    const at = { institutionId: a.id, academicYearId, day: "2027-10-21", recordedBy: SUPER };
    await withActor(SUPER, "test", (tx) =>
      tx.insert(studentAbsence).values([
        { ...at, enrolmentId: whole },
        { ...at, enrolmentId: part, halfDay: true },
      ]),
    );
    for (const id of [whole, part])
      expect(await approve(asNoor(), await asked(id, at.day, at.day, { length: "half" }))).toBe("ok");
    expect((await absencesOf(whole, a.id, DAY)).figures).toEqual({ away: 1, approved: 0, without: 1 });
    expect((await absencesOf(part, a.id, DAY)).figures).toEqual({ away: 0.5, approved: 0.5, without: 0 });
  });

  it("asks a reason to reject, and then records no absence", async () => {
    const id = await child("Reject Example");
    const request = await asked(id, "2027-10-28", "2027-10-28", { length: "half" });
    session.user = asNoor();
    const reject = (reason: string) => answerRequestAction(request, "reject", undefined, form({ reason }));
    expect(await reject("  ")).toMatchObject({ error: { code: "invalid", message: "Reason for the parent is required" } }); // prettier-ignore
    expect(await outcomeOf(id)).toEqual([null]);
    expect(mailed).toEqual([]);
    expect(code(await reject("The science test is that day."))).toBe("ok");
    expect((await requestsOf(id))[0]).toMatchObject({ outcome: "rejected", answerReason: "The science test is that day." }); // prettier-ignore
    expect(await absencesRows(id)).toEqual([]);
    expect(mailed).toEqual([{ kind: "leave_answered", requestId: request }]);
    expect(code(await answerRequestAction(request, "approve", undefined, form()))).toBe("ended");
    expect(code(await answerRequestAction("nope", "approve", undefined, form()))).toBe("not_found");
    expect(mailed).toHaveLength(1);
  });

  it("takes one of two answers given at the same moment", async () => {
    const id = await child("Twice Example");
    const request = await asked(id, "2027-11-03");
    const both = await Promise.all([
      answerRequest(asNoor(), { requestId: request, answer: "approve" }),
      answerRequest(asNoor(), { requestId: request, answer: "reject", reason: "No." }),
    ]);
    expect(both.map(code).sort()).toEqual(["ended", "ok"]);
  });

  it("cannot answer what was taken back, nor take back what was answered", async () => {
    const id = await child("Back Example");
    const request = await asked(id, "2027-11-04");
    const other = await child("Other Example");
    expect(code(await takeBackRequest(SUPER, { requestId: request, enrolmentId: other }))).toBe("not_found");
    expect(code(await takeBackRequest(SUPER, { requestId: request, enrolmentId: id }))).toBe("ok");
    expect(await approve(asNoor(), request)).toBe("ended");
    expect((await seen(asNoor())).answered).toContain(request);

    const next = await asked(id, "2027-11-05");
    expect(await approve(asNoor(), next)).toBe("ok");
    expect(code(await takeBackRequest(SUPER, { requestId: next, enrolmentId: id }))).toBe("ended");
    expect(await outcomeOf(id)).toEqual(["taken_back", "approved"]);
  });
});

describe("who answers (decision 7)", () => {
  it("is the child's new class teacher, and the teacher of the child's new class", async () => {
    const id = await child("Moves Example");
    const request = await asked(id, "2027-11-08");
    expect((await seen(asNoor())).waiting).toContain(request);
    expect((await seen(asTariq())).waiting).not.toContain(request);
    expect(await approve(asTariq(), request)).toBe("not_found");

    await place(id, two);
    expect((await seen(asTariq())).waiting).toContain(request);
    expect((await seen(asNoor())).waiting).not.toContain(request);
    expect(await approve(asNoor(), request)).toBe("not_found");

    // Noor takes Tariq's place as the class's teacher
    await teacherOf(one, null);
    await teacherOf(two, noor.person);
    try {
      expect((await seen(asNoor())).waiting).toContain(request);
      expect((await seen(asTariq())).waiting).toEqual([]);
      expect(await approve(asTariq(), request)).toBe("not_found");
      expect(await approve(asNoor(), request)).toBe("ok");
    } finally {
      await teacherOf(two, tariq.person);
      await teacherOf(one, noor.person);
    }
  });

  it("is the coordinator for a class with no teacher, and never the other institution's", async () => {
    const id = await child("Cover Example");
    const request = await asked(id, "2027-11-09");
    expect((await seen(asCoordinator())).waiting).toEqual([]);
    expect(await approve(asCoordinator(), request)).toBe("not_found");
    await teacherOf(one, null);
    try {
      expect((await seen(asCoordinator())).waiting).toContain(request);
      expect(await pendingLeaveRequests(asCoordinator(), DAY)).toBeGreaterThan(0);

      const theirs = signedIn(OFFICER, "academic_coordinator", b.id);
      expect(await seen(theirs)).toEqual({ waiting: [], answered: [] });
      expect(await pendingLeaveRequests(theirs, DAY)).toBe(0);
      expect(await approve(theirs, request)).toBe("not_found");
      expect(await approve(theirs, crypto.randomUUID())).toBe("not_found");
      session.user = signedIn(OFFICER, "accountant");
      expect(code(await answerRequestAction(request, "approve", undefined, form()))).toBe("not_found");

      expect(await approve(asCoordinator(), request)).toBe("ok");
    } finally {
      await teacherOf(one, noor.person);
    }
  });

  it("serves a request's file to whoever has the child's class, and nobody else", async () => {
    const id = await child("File Example");
    const request = await asked(id, "2027-11-10", "2027-11-10", { file: true });
    const bare = await asked(id, "2027-11-11");
    const status = async (who: SessionUser, of = request) => {
      session.user = who;
      const params = Promise.resolve({ kind: "leave-request", id: of });
      return (await files.GET(new Request("http://localhost"), { params })).status;
    };
    expect(await status(asNoor())).toBe(307);
    expect(await status(asNoor(), bare)).toBe(404);
    expect(await status(asNoor(), crypto.randomUUID())).toBe(404);
    expect(await status(asTariq())).toBe(404);
    expect(await status(asCoordinator())).toBe(404);
    expect(await status(signedIn(OFFICER, "admission_officer"))).toBe(404);
    expect(await status(signedIn(noor.userId, "teacher", b.id))).toBe(404);
    await place(id, two);
    expect(await status(asNoor())).toBe(404);
    expect(await status(asTariq())).toBe(307);
  });
});
