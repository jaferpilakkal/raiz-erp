import "./setup";
import { rolesFor } from "./users";
import { randomUUID } from "node:crypto";
import { and, asc, eq, inArray, notInArray, sql } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { SessionUser } from "@/lib/auth";
import type { Role } from "@/lib/authz";
import { today } from "@/lib/db/applications";
import { db } from "@/lib/db/client";
import { reregMail } from "@/lib/db/email";
import { familyBell } from "@/lib/db/family/bell";
import { openingOf } from "@/lib/db/reregistration";
import {
  academicYear,
  emailSend,
  enrolment,
  family,
  familyLogin,
  feePlan,
  feePlanLine,
  grade,
  guardian,
  nextGrade,
  reRegistration,
  student,
  tuitionRate,
} from "@/lib/db/schema";
import { withActor } from "@/lib/db/with-actor";
import { useTransport } from "@/lib/email/mailer";
import { sendQueued } from "@/lib/workflows/family/invitations";
import { INVITATIONS } from "@/lib/jobs";
import { openDue, saveWindow, sendOpenings, setStays } from "@/lib/workflows/reregistration";
import { nextDay } from "@/lib/books/dates";
import { frozenPlan } from "@/tests/factories";
import { code, gradeId, RLC, RZG, waiterFor, YEARS } from "./forms";
import { portal, type Child } from "./family-portal";

// Stage 5 task 3.3: opening re-registration, with a stand-in mailbox and 2028–2029 made for both institutions.
const session = vi.hoisted(() => ({ user: null as unknown }));
vi.mock("@/lib/auth", () => ({ requireUser: async () => session.user }));
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));
const { saveWindowAction } = await import("@/lib/actions/reregistration");

const TAG = `s5ro-${Date.now()}`;
const ADMIN = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const DAY = "2027-10-01";
const OPENS = "2027-10-10";
const CLOSES = "2027-11-10";
const NEXT: Record<string, string> = { [RLC]: randomUUID(), [RZG]: randomUUID() };
const NEXT_IDS = Object.values(NEXT);
const p = portal(TAG);
const at = (who: string) => `${who}.${TAG}@example.com`.toLowerCase();

let aisha: Child; // Grade 7, Raiz Learning Centre
let bilal: Child; // KG 1, Raiz Global: Aisha's brother, the younger
let chloe: Child;
let dana: Child; // Grade 9: finishes
let elia: Child; // Grade 9, marked to stay
let placed: Child; // next year's place is approved already
let silent: Child; // no address on record

type Mail = { from: { name: string }; to: string; subject: string };
const taken: Mail[] = [];
let refuse: (to: string) => boolean = () => false;
const stub = {
  sendMail: async (mail: object) => {
    if (refuse((mail as Mail).to)) throw new Error("550 mailbox unavailable");
    await new Promise((r) => setTimeout(r, 2)); // long enough for a second run to meet the first
    taken.push(mail as Mail);
  },
};

const asked = () => [aisha, bilal, chloe, elia, silent];
const everyone = () => [...asked(), dana, placed];
const rows = () =>
  db()
    .select()
    .from(reRegistration)
    .where(inArray(reRegistration.academicYearId, NEXT_IDS))
    .orderBy(asc(reRegistration.id));
const rowOf = async (c: Child) => (await rows()).find((r) => r.studentId === c.studentId);
const yearRow = async (institutionId: string) =>
  (await db().select().from(academicYear).where(eq(academicYear.id, NEXT[institutionId]!)))[0]!;
const open = (institutionId: string, opens: string, closes: string, day = DAY) =>
  saveWindow(ADMIN, { institutionId, opens, closes }, day);
const tuition = (institutionId: string, only = sql``) =>
  db().execute(sql`insert into tuition_rate
    (institution_id, academic_year_id, program_id, grade_id, annual_new, annual_rereg)
    select institution_id, ${NEXT[institutionId]!}, program_id, id, 1000, 900 from grade
    where institution_id = ${institutionId} ${only}`);
/** This year's places and fees, which opening must leave as they are. */
const thisYear = async () => {
  const places = await db()
    .select()
    .from(enrolment)
    .where(
      and(
        inArray(
          enrolment.studentId,
          everyone().map((c) => c.studentId),
        ),
        inArray(enrolment.academicYearId, YEARS),
      ),
    )
    .orderBy(asc(enrolment.id));
  const lines = await db()
    .select()
    .from(feePlanLine)
    .where(
      inArray(
        feePlanLine.feePlanId,
        places.map((e) => e.feePlanId),
      ),
    )
    .orderBy(asc(feePlanLine.id));
  return { places, lines };
};
const forgetMails = () =>
  db().transaction(async (tx) => {
    await tx.execute(sql`set local session_replication_role = replica`); // never deleted otherwise
    await tx.delete(emailSend).where(eq(emailSend.kind, "rereg_open"));
  });
/** As if the opening had just queued them again. */
const requeue = async () => {
  await forgetMails();
  await db()
    .update(reRegistration)
    .set({ mailQueuedAt: sql`now()`, mailedAt: null })
    .where(inArray(reRegistration.academicYearId, NEXT_IDS));
};
/** No window and nothing asked. */
const reset = async () => {
  await forgetMails();
  await db().delete(reRegistration).where(inArray(reRegistration.academicYearId, NEXT_IDS));
  await db()
    .update(academicYear)
    .set({ reregOpens: null, reregCloses: null, reregOpenedAt: null, openOnForm: false })
    .where(inArray(academicYear.id, NEXT_IDS));
};
const bellOf = async (c: Child) =>
  (await familyBell({ familyId: c.familyId })).filter((i) => i.key.startsWith("rereg:"));
const nine = async (who: string) =>
  p.admit(at(who), { studentName: `${who} ${TAG}`, gradeId: await gradeId("GRADE-9"), dob: "2013-03-04" });

beforeAll(async () => {
  useTransport(stub);
  for (const institutionId of [RLC, RZG]) {
    await db()
      .insert(academicYear)
      .values({
        id: NEXT[institutionId]!,
        institutionId,
        label: "2028-2029",
        startDate: "2028-04-01",
        endDate: "2029-03-31",
        termMonths: [7, 480, 3584],
      });
    await tuition(institutionId);
  }
  aisha = await p.admit(at("one"), { studentName: `Aisha ${TAG}` });
  bilal = await p.atGlobal(at("one"), { studentName: `Bilal ${TAG}` });
  chloe = await p.admit(at("two"), { studentName: `Chloe ${TAG}`, dob: "2016-06-06" });
  dana = await nine("Dana");
  elia = await nine("Elia");
  placed = await p.admit(at("five"), { studentName: `Faris ${TAG}` });
  silent = await p.admit(at("six"), { studentName: `Gina ${TAG}` });
  await db().update(family).set({ loginEmail: null }).where(eq(family.id, silent.familyId));
  await db().delete(guardian).where(eq(guardian.familyId, silent.familyId));
}, 60_000);
beforeEach(() => {
  taken.length = 0;
  refuse = () => false;
});
afterAll(async () => {
  useTransport(null);
  await reset();
  const next = await db().select().from(enrolment).where(inArray(enrolment.academicYearId, NEXT_IDS));
  await db().delete(enrolment).where(inArray(enrolment.academicYearId, NEXT_IDS));
  if (next.length)
    await db()
      .delete(feePlan)
      .where(
        inArray(
          feePlan.id,
          next.map((e) => e.feePlanId),
        ),
      );
  await db().delete(tuitionRate).where(inArray(tuitionRate.academicYearId, NEXT_IDS));
  await db().delete(academicYear).where(inArray(academicYear.id, NEXT_IDS));
  await p.cleanup();
});

describe("opening re-registration", () => {
  it("is refused while a grade asked has no fees next year or no next grade, naming it", async () => {
    const g1 = await gradeId("GRADE-1", RLC);
    await db()
      .delete(tuitionRate)
      .where(and(eq(tuitionRate.academicYearId, NEXT[RLC]!), eq(tuitionRate.gradeId, g1)));
    // Raiz Global is refused: its KG 2 goes to Grade 1 at the other institution
    const r = await open(RZG, OPENS, CLOSES);
    expect(r).toMatchObject({ ok: false, error: { code: "not_ready" } });
    expect(!r.ok && r.error.message).toContain("Grade 1 at Raiz Learning Centre has no fees");
    await tuition(RLC, sql`and id = ${g1}`);

    const g3 = await gradeId("GRADE-3", RLC);
    const [kept] = await db().select().from(nextGrade).where(eq(nextGrade.gradeId, g3));
    await db().delete(nextGrade).where(eq(nextGrade.gradeId, g3));
    try {
      const unset = await open(RLC, OPENS, CLOSES);
      expect(!unset.ok && unset.error.message).toContain("Grade 3 has no next grade yet.");
    } finally {
      await db().insert(nextGrade).values(kept!);
    }
    expect(await yearRow(RLC)).toMatchObject({ reregOpens: null });
  });

  it("names in its window the grade whose fees are at the other institution (Y1)", async () => {
    expect((await openingOf(RZG, DAY))!.elsewhere).toEqual([
      { grade: "KG 2", next: "Grade 1 at Raiz Learning Centre" },
    ]);
    expect((await openingOf(RLC, DAY))!.elsewhere).toEqual([]);
  });

  it("is refused for a first day past, a last day before it or one after this school year", async () => {
    expect(code(await open(RLC, "2027-09-30", CLOSES))).toBe("past");
    expect(code(await open(RLC, OPENS, "2027-10-09"))).toBe("order");
    expect(code(await open(RLC, OPENS, "2028-04-01"))).toBe("late");
  });

  it("opens at once when the first day is today", async () => {
    expect(code(await open(RLC, DAY, CLOSES))).toBe("ok");
    expect(await yearRow(RLC)).toMatchObject({ openOnForm: true, reregOpenedAt: expect.any(Date) });
    expect(await rowOf(aisha)).toMatchObject({ askedAt: expect.any(Date) });
    await reset();
  });

  it("opens on the first day: the tick and every child asked, with this year as it was", async () => {
    await p.allocate(aisha);
    expect(code(await setStays(ADMIN, { enrolmentId: elia.enrolmentId, stays: true, note: null }, DAY))).toBe("ok");
    const [e] = await db().select().from(enrolment).where(eq(enrolment.id, placed.enrolmentId));
    const [fp] = await db()
      .insert(feePlan)
      .values({
        institutionId: RLC,
        academicYearId: NEXT[RLC]!,
        gradeId: e!.gradeId,
        admissionType: "new",
        ...frozenPlan(await yearRow(RLC)),
      })
      .returning({ id: feePlan.id });
    await db().insert(enrolment).values({
      institutionId: RLC,
      academicYearId: NEXT[RLC]!,
      gradeId: e!.gradeId,
      programId: e!.programId,
      admissionType: "new",
      studentId: placed.studentId,
      feePlanId: fp!.id,
      status: "approved",
    });
    const before = await thisYear();

    expect(code(await open(RZG, OPENS, CLOSES))).toBe("ok");
    expect(code(await open(RLC, OPENS, CLOSES))).toBe("ok");
    await openDue(nextDay(DAY));
    expect((await rows()).map((r) => r.askedAt)).toEqual([null]); // the mark alone
    expect(await yearRow(RLC)).toMatchObject({ openOnForm: false, reregOpenedAt: null });

    await openDue(OPENS);
    expect(await yearRow(RLC)).toMatchObject({ openOnForm: true });
    expect(await yearRow(RZG)).toMatchObject({ openOnForm: true });
    // nothing is paid by anyone here: a child who owes is asked all the same
    for (const c of asked())
      expect(await rowOf(c)).toMatchObject({ askedAt: expect.any(Date), mailQueuedAt: expect.any(Date) });
    expect(await rowOf(bilal)).toMatchObject({ academicYearId: NEXT[RZG] });
    expect(await rowOf(dana)).toBeUndefined();
    expect(await rowOf(placed)).toBeUndefined();
    expect(await thisYear()).toEqual(before);

    const once = await rows();
    await openDue(OPENS);
    expect(await rows()).toEqual(once);
    // a tick taken off later stays off
    await db().update(academicYear).set({ openOnForm: false }).where(eq(academicYear.id, NEXT[RLC]!));
    await openDue(OPENS);
    expect(await yearRow(RLC)).toMatchObject({ openOnForm: false });
  });

  it("shares the run's mails with the invitations, the invitations first", async () => {
    await db()
      .update(familyLogin)
      .set({ inviteQueuedAt: null })
      .where(notInArray(familyLogin.familyId, [chloe.familyId]));
    await db()
      .insert(familyLogin)
      .values({ familyId: chloe.familyId, inviteQueuedAt: sql`now()` })
      .onConflictDoUpdate({ target: familyLogin.familyId, set: { inviteQueuedAt: sql`now()`, invitedAt: null } });
    const run = { left: 2 };
    await sendQueued(run);
    await sendOpenings(run);
    expect(taken.map((m) => m.to)[0]).toBe(at("two"));
    expect(taken).toHaveLength(2);
    expect(taken[1]!.subject).toContain("coming back");
  });

  it("an invitation refused for good keeps none of the opening's mails back", async () => {
    await requeue();
    await db()
      .insert(familyLogin)
      .values({ familyId: dana.familyId, inviteQueuedAt: sql`now()` })
      .onConflictDoUpdate({ target: familyLogin.familyId, set: { inviteQueuedAt: sql`now()`, invitedAt: null } });
    refuse = (to) => to === at("dana");
    await INVITATIONS.invitations!(OPENS);
    expect(taken.map((m) => m.to).sort()).toEqual([at("elia"), at("one"), at("two")].sort());
    await db().update(familyLogin).set({ inviteQueuedAt: null }).where(eq(familyLogin.familyId, dana.familyId));
  });

  it("sends one mail to a family, stops at a refusal and mails it by the next run", async () => {
    await requeue();
    refuse = () => true;
    expect(await sendOpenings({ left: 40 })).toBe(0);
    refuse = () => false;
    await sendOpenings({ left: 40 });
    // the family without an address is passed, and nothing waits for it
    expect(taken.map((m) => m.to).sort()).toEqual([at("elia"), at("one"), at("two")].sort());
    const one = taken.find((m) => m.to === at("one"))!;
    expect(one.subject).toBe("Next school year: are Aisha and Bilal coming back?");
    expect(one.from.name).toBe("Raiz Learning Centre"); // the eldest's
    expect(await rowOf(silent)).toMatchObject({ mailQueuedAt: null, mailedAt: null });
    expect(await sendOpenings({ left: 40 })).toBe(0);
    expect(taken).toHaveLength(3);
  });

  it("sends none twice with two runs at once", async () => {
    await requeue();
    await Promise.all([sendOpenings({ left: 40 }), sendOpenings({ left: 40 })]);
    expect(taken).toHaveLength(3);
    expect(new Set(taken.map((m) => m.to)).size).toBe(3);
  });

  it("rings the parent's bell until each child has an answer or a place", async () => {
    const [item] = await bellOf(aisha);
    expect(item!.text).toContain("Aisha and Bilal");
    expect(await bellOf(placed)).toEqual([]);
    // however long the window: other items leave the bell after 60 days
    const { askedAt } = (await rowOf(aisha))!;
    const asked = (at: Date | null) =>
      db().update(reRegistration).set({ askedAt: at }).where(eq(reRegistration.studentId, aisha.studentId));
    await asked(new Date(Date.now() - 70 * 86_400_000));
    expect((await bellOf(aisha)).map((i) => i.text)).toContainEqual(expect.stringContaining("answer for Aisha by"));
    await asked(askedAt);
    const answered = { answer: "not_coming_back" as const, reason: "Moving away", answeredBy: ADMIN };
    const ids = [aisha.studentId, bilal.studentId];
    await db()
      .update(reRegistration)
      .set({ ...answered, answeredAt: new Date() })
      .where(inArray(reRegistration.studentId, ids));
    expect(await bellOf(aisha)).toEqual([]);
    await db()
      .update(reRegistration)
      .set({ answer: null, reason: null, answeredBy: null, answeredAt: null })
      .where(inArray(reRegistration.studentId, ids));
  });

  it("gives two children of one first name their whole names, in the mail and on the bell", async () => {
    const rename = (fullName: string) =>
      withActor(ADMIN, "test", (tx) => tx.update(student).set({ fullName }).where(eq(student.id, bilal.studentId)));
    const both = [`Aisha ${TAG}`, `Aisha Bilal ${TAG}`]; // the eldest first
    await rename(both[1]!);
    try {
      const mail = await reregMail(aisha.familyId, [(await rowOf(aisha))!.id, (await rowOf(bilal))!.id]);
      expect(mail!.facts.children).toEqual(both);
      expect((await bellOf(aisha))[0]!.text).toContain(`answer for ${both.join(" and ")} by`);
    } finally {
      await rename(`Bilal ${TAG}`);
    }
  });

  it("neither mails nor rings once the last day has passed", async () => {
    await requeue();
    const closes = (reregOpens: string, reregCloses: string) =>
      db().update(academicYear).set({ reregOpens, reregCloses }).where(inArray(academicYear.id, NEXT_IDS));
    await closes("2026-01-10", "2026-02-10");
    expect(await sendOpenings({ left: 40 })).toBe(0);
    expect(taken).toEqual([]);
    expect(await rowOf(aisha)).toMatchObject({ mailQueuedAt: null, mailedAt: null });
    expect(await bellOf(aisha)).toEqual([]);
    await closes(OPENS, CLOSES);
  });

  it("asks a child approved after the opening, and nobody after the last day", async () => {
    const late = await p.admit(at("late"), { studentName: `Hana ${TAG}` });
    await openDue("2027-10-20");
    expect(await rowOf(late)).toMatchObject({ askedAt: expect.any(Date) });
    const after = await p.admit(at("after"), { studentName: `Iman ${TAG}` });
    await openDue(nextDay(CLOSES));
    expect(await rowOf(after)).toBeUndefined();
  });

  it("keeps the first day once opened, and the last until it has passed", async () => {
    expect(code(await open(RZG, nextDay(OPENS), CLOSES, "2027-10-15"))).toBe("opened");
    expect(code(await open(RZG, OPENS, "2027-11-20", "2027-10-15"))).toBe("ok");
    expect(await yearRow(RZG)).toMatchObject({ reregCloses: "2027-11-20" });
    expect(code(await open(RZG, OPENS, "2027-12-10", "2027-11-21"))).toBe("closed");
  });

  it("does not open a window moved while the run waited for it", async () => {
    await reset();
    expect(code(await open(RLC, OPENS, CLOSES))).toBe("ok");
    let run: Promise<void> | undefined;
    await db().transaction(async (tx) => {
      await tx.update(academicYear).set({ reregOpens: "2027-10-20" }).where(eq(academicYear.id, NEXT[RLC]!));
      run = openDue(OPENS);
      expect(await waiterFor(sql`locktype = 'transactionid'`)).not.toBeNull();
    });
    await run;
    expect(await yearRow(RLC)).toMatchObject({ openOnForm: false, reregOpenedAt: null });
  });

  it("is saved only by the super admin or that institution's admin", async () => {
    await reset();
    const as = (role: Role, ...institutionIds: string[]): SessionUser => ({
      id: "ffffffff-ffff-4fff-8fff-ffffffffffff",
      ...rolesFor(role, institutionIds),
      isActive: true,
      institutionIds,
      fullName: "Test",
      email: null,
      employmentId: null,
    });
    const form = new FormData();
    form.set("opens", nextDay(today()));
    form.set("closes", nextDay(nextDay(today())));
    for (const user of [as("academic_coordinator", RLC), as("institution_admin", RZG)]) {
      session.user = user;
      expect(await saveWindowAction(RLC, undefined, form)).toMatchObject({ ok: false, error: { code: "not_found" } });
    }
    expect(await yearRow(RLC)).toMatchObject({ reregOpens: null });
    session.user = as("institution_admin", RLC);
    expect(await saveWindowAction(RLC, undefined, form)).toEqual({ ok: true });
    expect(await yearRow(RLC)).toMatchObject({ reregOpens: nextDay(today()) });
  });
});
