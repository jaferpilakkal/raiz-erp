// Stage 5 task 5.1 (Y5): who has answered, the number beside the menu, "Remind all" through the one queue of mail, the
// export, and the office answering for a parent. 2028–2029 is made for both institutions, with a stand-in mailbox.
import "./setup";
import { authUserFor } from "./users";
import { and, eq, gte, inArray, sql } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { nextDay } from "@/lib/books/dates";
import { db } from "@/lib/db/client";
import {
  answersExport,
  answersScreen,
  NO_CLASS,
  openingBlocks,
  pendingAnswers,
  placesOf,
  reregYears,
  type AnswerRow,
  type AnswersPick,
} from "@/lib/db/reregistration";
import {
  academicYear,
  application,
  document,
  emailSend,
  enrolment,
  exportLog,
  feePlan,
  grade,
  guardian,
  reRegistration,
  student,
  tuitionRate,
} from "@/lib/db/schema";
import { useTransport } from "@/lib/email/mailer";
import { formatClass, formatDate, formatYear } from "@/lib/format";
import { INVITATIONS } from "@/lib/jobs";
import { reRegisterInput } from "@/lib/validators/reregistration";
import { approveApplication } from "@/lib/workflows/approve";
import { sendQueued } from "@/lib/workflows/family/invitations";
import {
  exportAnswers,
  notComing,
  remindAll,
  reRegister,
  sendLetters,
  sendOpenings,
  sendReminders,
  setStays,
} from "@/lib/workflows/reregistration";
import { confirmApplication } from "@/lib/workflows/review";
import { frozenPlan } from "@/tests/factories";
import { SUPER, yearAt } from "./books";
import { portal, type Child } from "./family-portal";
import { areaId, clearExports, code, gradeId, OFFICER, RLC, RZG } from "./forms";

// the queue's senders stay real; one test replaces each once to see the job's order and shared limit
vi.mock("@/lib/workflows/family/invitations", async (real) => {
  const m = await real<typeof import("@/lib/workflows/family/invitations")>();
  return { ...m, sendQueued: vi.fn(m.sendQueued) };
});
vi.mock("@/lib/workflows/reregistration", async (real) => {
  const m = await real<typeof import("@/lib/workflows/reregistration")>();
  return {
    ...m,
    sendOpenings: vi.fn(m.sendOpenings),
    sendLetters: vi.fn(m.sendLetters),
    sendReminders: vi.fn(m.sendReminders),
  };
});

const COORDINATOR = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const DAY = "2027-05-01"; // the year asked from is 2027–2028, the one asked about 2028–2029
const OPENS = "2027-04-10";
const CLOSES = "2027-06-30";
const AFTER = "2027-07-01";
const START = "2028-04-01";
const TAG = `s5ro5-${Date.now()}`;
const p = portal(TAG);
const next: Record<string, string> = {};
const mine: Child[] = [];
let baniyas = "";
let divisionId = "";

let aisha: Child; // not answered, in a class
let omar: Child; // her brother, not answered
let chloe: Child; // re-registered, the form waits
let faris: Child; // next year's place is approved
let nora: Child; // not coming back
let elia: Child; // Grade 9, marked to stay; no father on record
let wafa: Child; // withdrawn
let kian: Child; // KG 2 at Raiz Global

type Mail = { to: string; subject: string };
const taken: Mail[] = [];
let refuse = false;

const officer = authUserFor(OFFICER, "admission_officer", RLC);
const admin = authUserFor(SUPER, "institution_admin", RLC, RZG);
const at = (who: string) => `${who}.${TAG}@example.com`.toLowerCase();
const child = async (who: string, over: Record<string, unknown> = {}, email = who) => {
  const c = await p.admit(at(email), { studentName: `${who} ${TAG}`, ...over });
  mine.push(c);
  return c;
};
const ask = (c: Child, goes = RLC) =>
  db()
    .insert(reRegistration)
    .values({
      studentId: c.studentId,
      enrolmentId: c.enrolmentId,
      institutionId: goes,
      academicYearId: next[goes]!,
      askedAt: new Date(),
    })
    .onConflictDoUpdate({
      target: [reRegistration.studentId, reRegistration.academicYearId],
      set: { askedAt: new Date() },
    });
const rowOf = async (c: Child) =>
  (await db().select().from(reRegistration).where(eq(reRegistration.studentId, c.studentId)))[0]!;
const noOf = async (c: Child) =>
  (await db().select({ no: student.admissionNo }).from(student).where(eq(student.id, c.studentId)))[0]!.no;
const screen = (pick: AnswersPick = {}, user = officer) => answersScreen(user, { institutionId: RLC, ...pick }, DAY);
const ids = (list: (Child | AnswerRow)[]) => list.map((r) => r.studentId).sort();
const openedAt = (value: Date | null) =>
  db()
    .update(academicYear)
    .set({ reregOpenedAt: value })
    .where(inArray(academicYear.id, Object.values(next)));
const remind = (day = DAY) => remindAll(OFFICER, { institutionId: RLC }, day);
const setAnswered = (children: Child[], answered: boolean) =>
  db()
    .update(reRegistration)
    .set(
      answered
        ? { answer: "not_coming_back", reason: "Moving", answeredBy: OFFICER, answeredAt: new Date() }
        : { answer: null, reason: null, answeredBy: null, answeredAt: null },
    )
    .where(
      inArray(
        reRegistration.studentId,
        children.map((c) => c.studentId),
      ),
    );
/** "Re-register" by the office, from a page as the record fills it. */
const answer = async (c: Child, who: string) =>
  reRegister(
    { userId: OFFICER },
    reRegisterInput.parse({
      enrolmentId: c.enrolmentId,
      version: 0,
      email: at(who),
      fatherMobile: "+971 50 000 0101",
      areaId: baniyas,
      villaDetails: "Villa 1",
      transportOptIn: "no",
    }),
    {},
    DAY,
  );

beforeAll(async () => {
  useTransport({
    sendMail: async (mail: object) => {
      if (refuse) throw new Error("550 mailbox unavailable");
      taken.push(mail as Mail);
    },
  });
  const dates = { label: "2028-2029", startDate: START, endDate: "2029-03-31" };
  baniyas = await areaId("Baniyas", RLC);
  for (const i of [RLC, RZG]) {
    next[i] = await yearAt(i, dates);
    const grades = await db().select().from(grade).where(eq(grade.institutionId, i));
    await db()
      .insert(tuitionRate)
      .values(
        grades.map((g) => ({
          institutionId: i,
          academicYearId: next[i]!,
          programId: g.programId,
          gradeId: g.id,
          annualNew: 1000,
          annualRereg: 900,
        })),
      );
  }
  await db()
    .update(academicYear)
    .set({ reregOpens: OPENS, reregCloses: CLOSES, reregOpenedAt: new Date() })
    .where(inArray(academicYear.id, Object.values(next)));

  const nine = { gradeId: await gradeId("GRADE-9"), dob: "2013-03-04" };
  aisha = await child("Aisha", {}, "one");
  omar = await child("Omar", { dob: "2017-01-01" }, "one");
  chloe = await child("Chloe");
  faris = await child("Faris");
  nora = await child("Nora");
  elia = await child("Elia", nine);
  await child("Dana", nine); // Grade 9: finishes
  wafa = await child("Wafa");
  kian = await p.atGlobal(at("kian"), {
    studentName: `Kian ${TAG}`,
    gradeId: await gradeId("KG-2"),
    dob: "2021-05-01",
  });
  mine.push(kian);

  divisionId = (await p.allocate(aisha)).divisionId;
  const father = (c: Child) => and(eq(guardian.familyId, c.familyId), eq(guardian.relation, "father"));
  await db().update(guardian).set({ mobile: "+971523334444" }).where(father(aisha));
  await db().delete(guardian).where(father(elia));
  await db()
    .update(guardian)
    .set({ mobile: "+971551112222" })
    .where(and(eq(guardian.familyId, elia.familyId), eq(guardian.relation, "mother")));

  for (const c of [aisha, omar, chloe, nora, wafa]) await ask(c);
  await ask(kian);
  await p.withdraw(wafa, "2026-12-01");
  expect(await answer(chloe, "Chloe")).toEqual({ ok: true });
  expect(await notComing({ userId: OFFICER }, { enrolmentId: nora.enrolmentId, reason: "Moving" }, DAY)).toEqual({
    ok: true,
  });
  expect(await setStays(COORDINATOR, { enrolmentId: elia.enrolmentId, stays: true, note: null }, DAY)).toEqual({
    ok: true,
  });

  const [e] = await db().select().from(enrolment).where(eq(enrolment.id, faris.enrolmentId));
  const place = {
    institutionId: RLC,
    academicYearId: next[RLC]!,
    gradeId: await gradeId("GRADE-8"),
    admissionType: "re_registration" as const,
  };
  const [fp] = await db()
    .insert(feePlan)
    .values({ ...place, ...frozenPlan({ startDate: START, termMonths: [7, 480, 3584] }) })
    .returning({ id: feePlan.id });
  await db()
    .insert(enrolment)
    .values({ ...place, studentId: faris.studentId, programId: e!.programId, feePlanId: fp!.id, status: "approved" });
}, 120_000);

beforeEach(async () => {
  taken.length = 0;
  refuse = false;
  // no reminder waits or went
  await db().transaction(async (tx) => {
    await tx.execute(sql`set local session_replication_role = replica`); // never deleted otherwise
    await tx.delete(emailSend).where(eq(emailSend.kind, "rereg_reminder"));
  });
  await db()
    .update(reRegistration)
    .set({ reminderQueuedAt: null, remindedAt: null })
    .where(inArray(reRegistration.academicYearId, Object.values(next)));
});

afterAll(async () => {
  useTransport(null);
  await clearExports(sql`what = 'rereg_answers'`);
  const students = mine.map((c) => c.studentId);
  const years = Object.values(next);
  if (students.length) {
    await db().delete(reRegistration).where(inArray(reRegistration.studentId, students));
    // a place's letter and a mail's row are never deleted otherwise
    await db().transaction(async (tx) => {
      await tx.execute(sql`set local session_replication_role = replica`);
      const placed = tx
        .select({ id: enrolment.id })
        .from(enrolment)
        .where(and(inArray(enrolment.studentId, students), inArray(enrolment.academicYearId, years)));
      const forms = tx.select({ id: application.id }).from(application).where(inArray(application.studentId, students));
      await tx.delete(document).where(inArray(document.enrolmentId, placed));
      await tx.delete(emailSend).where(inArray(emailSend.enrolmentId, placed));
      await tx.delete(emailSend).where(inArray(emailSend.applicationId, forms));
    });
    const later = await db()
      .delete(enrolment)
      .where(and(inArray(enrolment.studentId, students), inArray(enrolment.academicYearId, years)))
      .returning({ plan: enrolment.feePlanId });
    const forms = await db()
      .delete(application)
      .where(inArray(application.studentId, students))
      .returning({ plan: application.feePlanId });
    const plans = [...later, ...forms].flatMap((r) => r.plan ?? []);
    if (plans.length) await db().delete(feePlan).where(inArray(feePlan.id, plans));
  }
  await p.cleanup();
  await db().delete(tuitionRate).where(inArray(tuitionRate.academicYearId, years));
  await db().delete(academicYear).where(inArray(academicYear.id, years));
});

describe("who has answered (Y5)", () => {
  it("counts each child once, under the tab of where they stand", async () => {
    const s = await screen();
    expect(s.counts).toEqual({ not_answered: 3, re_registered: 2, not_coming_back: 1 });
    expect(s.finish).toEqual({ count: 1, grades: "Grade 9" });
    expect(ids(s.rows)).toEqual(ids([aisha, omar, elia])); // the withdrawn child is on no tab
    expect(ids((await screen({ tab: "re_registered" })).rows)).toEqual(ids([chloe, faris]));
    expect(ids((await screen({ tab: "not_coming_back" })).rows)).toEqual(ids([nora]));
    // KG 2 is on Raiz Global's list, though their form goes to the other institution
    const global = await screen({ institutionId: RZG }, admin);
    expect(global.counts).toEqual({ not_answered: 1, re_registered: 0, not_coming_back: 0 });
    expect(ids(global.rows)).toEqual(ids([kian]));
  });

  it("moves a Grade 9 child marked to stay from finishing to Not answered", async () => {
    const mark = (stays: boolean) => setStays(COORDINATOR, { enrolmentId: elia.enrolmentId, stays, note: null }, DAY);
    expect(await mark(false)).toEqual({ ok: true });
    expect(await screen()).toMatchObject({ counts: { not_answered: 2 }, finish: { count: 2 } });
    expect(await mark(true)).toEqual({ ok: true });
    expect(await screen()).toMatchObject({ counts: { not_answered: 3 }, finish: { count: 1 } });
  });

  it("lists nothing before the opening", async () => {
    await openedAt(null);
    try {
      expect(await screen()).toMatchObject({ rows: [], open: false, counts: { not_answered: 0, re_registered: 0 } });
      expect(await pendingAnswers(officer, DAY)).toBe(0);
      expect(await answersExport(officer, { institutionId: RLC }, DAY)).toBeNull();
      expect(await exportAnswers(officer, { institutionId: RLC }, "csv", DAY)).toBeNull();
      expect(code(await remind())).toBe("not_open");
    } finally {
      await openedAt(new Date());
    }
  });

  it("finds by name, admission number and a mobile however it is typed", async () => {
    expect(ids((await screen({ q: "aisha" })).rows)).toEqual(ids([aisha]));
    expect(ids((await screen({ q: (await noOf(omar))! })).rows)).toEqual(ids([omar]));
    for (const q of [
      "00971 52 333 4444",
      "+971 52 333 4444",
      "+971523334444",
      "052 333 4444",
      "52 333 4444",
      "523334444",
    ])
      expect(ids((await screen({ q })).rows)).toEqual(ids([aisha, omar]));
  });

  it("filters by class, and keeps to the user's institutions", async () => {
    expect(ids((await screen({ classId: divisionId })).rows)).toEqual(ids([aisha]));
    expect(ids((await screen({ classId: NO_CLASS })).rows)).toEqual(ids([omar, elia]));
    const crafted = await screen({ institutionId: RZG });
    expect(crafted.institution!.id).toBe(RLC);
    expect(ids(crafted.rows)).toEqual(ids([aisha, omar, elia]));
  });

  it("shows the father, or the mother when there is no father", async () => {
    const rows = (await screen()).rows;
    const parentOf = (c: Child) => rows.find((r) => r.studentId === c.studentId)!.parent;
    expect(parentOf(aisha)).toMatchObject({ name: "Fictional Father", mobile: "+971523334444" });
    expect(parentOf(elia)).toMatchObject({ name: "Fictional Mother", mobile: "+971551112222" });
  });

  it("counts for the menu what the lists show as not answered", async () => {
    expect(await pendingAnswers(officer, DAY)).toBe((await screen()).counts.not_answered);
    const both =
      (await screen()).counts.not_answered + (await screen({ institutionId: RZG }, admin)).counts.not_answered;
    expect(await pendingAnswers(admin, DAY)).toBe(both);
    expect(await pendingAnswers(authUserFor(COORDINATOR, "academic_coordinator", RLC), DAY)).toBe(0);
  });
});

describe("Remind all, and the one queue of mail", () => {
  it("queues only the children asked and not answered, and not twice", async () => {
    expect(await remind()).toEqual({ ok: true, message: "The parents of 2 students will be reminded by email." });
    const queued = await db()
      .select({ id: reRegistration.studentId })
      .from(reRegistration)
      .where(
        and(
          inArray(reRegistration.academicYearId, Object.values(next)),
          sql`${reRegistration.reminderQueuedAt} is not null`,
        ),
      );
    // Elia was never asked, and Kian is on the other institution's list
    expect(queued.map((r) => r.id).sort()).toEqual(ids([aisha, omar]));
    expect(code(await remind())).toBe("nobody");
  });

  it("sends one mail that names both brothers, records the day and leaves nothing waiting", async () => {
    await remind();
    expect(await sendReminders({ left: 40 })).toBe(1);
    expect(taken).toMatchObject([
      { to: at("one"), subject: "Reminder: are Aisha and Omar coming back next school year?" },
    ]);
    for (const c of [aisha, omar])
      expect(await rowOf(c)).toMatchObject({ reminderQueuedAt: null, remindedAt: expect.any(Date) });
    expect((await screen({ q: "aisha" })).rows[0]!.remindedAt).toEqual(expect.any(Date));
    expect(await sendReminders({ left: 40 })).toBe(0);
    expect(taken).toHaveLength(1);
  });

  it("is refused a second time the same day, not the next, and never after the last day", async () => {
    await db()
      .update(reRegistration)
      .set({ remindedAt: new Date(`${DAY}T08:00:00Z`) })
      .where(inArray(reRegistration.studentId, [aisha.studentId, omar.studentId]));
    expect(await remind()).toMatchObject({ ok: false, error: { code: "nobody" } });
    expect(code(await remind(nextDay(DAY)))).toBe("ok");
    expect(code(await remind(AFTER))).toBe("closed");
  });

  it("does not name a child who answered before the run, nor mail a family with nobody left", async () => {
    try {
      await remind();
      await setAnswered([omar], true);
      expect(await sendReminders({ left: 40 })).toBe(1);
      expect(taken[0]!.subject).toBe("Reminder: is Aisha coming back next school year?");

      await setAnswered([omar], false);
      await db()
        .update(reRegistration)
        .set({ remindedAt: null })
        .where(inArray(reRegistration.studentId, [aisha.studentId, omar.studentId]));
      await remind();
      await setAnswered([aisha, omar], true);
      expect(await sendReminders({ left: 40 })).toBe(0);
      expect(taken).toHaveLength(1);
      expect(await rowOf(aisha)).toMatchObject({ reminderQueuedAt: null, remindedAt: null });
    } finally {
      await setAnswered([aisha, omar], false);
    }
  });

  it("puts a refused mail back in the queue with the earlier day kept", async () => {
    const earlier = new Date("2026-12-01T08:00:00Z"); // the queue compares it with the real clock
    await db()
      .update(reRegistration)
      .set({ remindedAt: earlier })
      .where(inArray(reRegistration.studentId, [aisha.studentId, omar.studentId]));
    await remind();
    refuse = true;
    expect(await sendReminders({ left: 40 })).toBe(0);
    expect(await rowOf(aisha)).toMatchObject({ reminderQueuedAt: expect.any(Date), remindedAt: earlier });
    refuse = false;
    expect(await sendReminders({ left: 40 })).toBe(1);
    expect((await rowOf(aisha)).reminderQueuedAt).toBeNull();
  });

  it("sends no more than the run has left", async () => {
    await ask(elia);
    try {
      await remind();
      expect(await sendReminders({ left: 1 })).toBe(1);
      expect(taken).toHaveLength(1);
      expect(await sendReminders({ left: 40 })).toBe(1);
    } finally {
      await db().update(reRegistration).set({ askedAt: null }).where(eq(reRegistration.studentId, elia.studentId));
    }
  });

  it("gives the four kinds one limit of 40, in order, and one that throws keeps none from its turn", async () => {
    const turns: [string, { left: number }, number][] = [];
    const turn = (name: string) => async (run?: { left: number }) => {
      turns.push([name, run!, run!.left]);
      run!.left -= 1;
      return 1;
    };
    vi.mocked(sendQueued).mockImplementationOnce(async (run) => {
      await turn("invitations")(run);
      throw new Error("invitations failed");
    });
    vi.mocked(sendOpenings).mockImplementationOnce(turn("openings"));
    vi.mocked(sendLetters).mockImplementationOnce(turn("letters"));
    vi.mocked(sendReminders).mockImplementationOnce(turn("reminders"));
    await expect(INVITATIONS.invitations!(DAY)).rejects.toThrow("invitations failed");
    expect(turns.map(([name, , left]) => [name, left])).toEqual([
      ["invitations", 40],
      ["openings", 39],
      ["letters", 38],
      ["reminders", 37],
    ]);
    expect(new Set(turns.map(([, run]) => run)).size).toBe(1);
  });
});

describe("the export, the opening and the office's answer", () => {
  it("exports the open tab's rows and columns, and logs it", async () => {
    const started = new Date();
    const shown = (await screen()).rows;
    const file = await exportAnswers(officer, { institutionId: RLC, tab: "not_answered" }, "csv", DAY);
    const [head, ...lines] = file!
      .toString("utf8")
      .replace(/^\uFEFF/, "")
      .trimEnd()
      .split("\r\n");
    expect(head).toBe("Adm. no.,Student,Class,Next year,Parent,Mobile,Last reminder");
    expect(lines.map((l) => l.split(",").slice(0, 3))).toEqual(
      shown.map((r) => [r.admissionNo, r.name, formatClass(r.grade, r.division)]),
    );
    const logged = await db()
      .select()
      .from(exportLog)
      .where(and(eq(exportLog.actorUserId, OFFICER), eq(exportLog.what, "rereg_answers"), gte(exportLog.at, started)));
    expect(logged).toMatchObject([{ rowCount: 3, filters: { tab: "not_answered", format: "csv" } }]);
  });

  it("is not ready while the other institution's next year begins before this one has ended", async () => {
    const { now } = await reregYears(RZG, DAY);
    // as if Raiz Global's year ran on into April
    const longer = { ...now!, endDate: "2028-04-30" };
    expect(await openingBlocks(longer, await placesOf(now!))).toContain(
      `${formatYear("2028-2029")} at Raiz Learning Centre begins on ${formatDate(START)}, before this school year ends on ${formatDate(longer.endDate)}.`,
    );
  });

  it("takes the office's Not coming back after the last day, with who said so", async () => {
    const hadi = await child("Hadi");
    await ask(hadi);
    const input = { enrolmentId: hadi.enrolmentId, reason: "Moving abroad" };
    expect(code(await notComing({ userId: OFFICER }, input, AFTER))).toBe("closed");
    expect((await rowOf(hadi)).answer).toBeNull();
    expect(await notComing({ userId: OFFICER, saidSo: "Mother, by phone" }, input, AFTER)).toEqual({ ok: true });
    expect(await rowOf(hadi)).toMatchObject({ answer: "not_coming_back", saidSo: "Mother, by phone" });
    const rows = (await screen({ tab: "not_coming_back" })).rows;
    expect(rows.find((r) => r.studentId === hadi.studentId)).toMatchObject({
      reason: "Moving abroad",
      saidSo: "Mother, by phone",
    });
  });

  it("queues the letter of an answer approved among many, and sends it as a letter", async () => {
    const lina = await child("Lina");
    // a photo, or she is not approved among many
    await db().update(student).set({ photoPath: "students/lina/photo.jpg" }).where(eq(student.id, lina.studentId));
    await ask(lina);
    expect(await answer(lina, "Lina")).toEqual({ ok: true });
    const id = (await rowOf(lina)).applicationId!;
    const [form] = await db().select().from(application).where(eq(application.id, id));
    const confirmed = await confirmApplication(
      OFFICER,
      id,
      {
        version: form!.version,
        gradeId: form!.gradeId,
        admissionType: "re_registration",
        admissionNo: form!.admissionNo!,
        admissionDate: START,
      },
      "confirm",
    );
    expect(code(confirmed)).toBe("ok");
    expect(code(await approveApplication(OFFICER, id, { bulk: true }))).toBe("ok");
    expect(await rowOf(lina)).toMatchObject({ mailQueuedAt: expect.any(Date), mailedAt: null });
    expect(await sendOpenings({ left: 40 })).toBe(0); // the question is answered
    expect(await sendLetters({ left: 40 })).toBe(1);
    expect(taken.map((m) => m.to)).toContain(at("lina"));
    expect((await rowOf(lina)).mailQueuedAt).toBeNull();

    // a place given up while its letter waits: nobody is written to
    await db().update(reRegistration).set({ mailQueuedAt: new Date() }).where(eq(reRegistration.studentId, lina.studentId)); // prettier-ignore
    await db()
      .update(enrolment)
      .set({ status: "withdrawn", statusReason: "Moving", statusEffectiveDate: DAY })
      .where(eq(enrolment.applicationId, id));
    taken.length = 0;
    expect(await sendLetters({ left: 40 })).toBe(0);
    expect(await sendOpenings({ left: 40 })).toBe(0);
    expect(taken).toEqual([]);
  });
});
