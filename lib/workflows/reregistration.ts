// Re-registration (stage 5, DR-49): who stays in the same grade (Y2), opening it (Y1), the mails of the first day and
// the parent's answer (Y3, Y4). This file is the one writer of `re_registration` (guard test).
import { and, asc, desc, eq, gte, inArray, isNotNull, lt, ne, not, sql } from "drizzle-orm";
import {
  changedSections,
  childNumber,
  correctedSections,
  questionState,
  type ReregValues,
} from "@/lib/applications/rereg";
import { formFromStudent, loginEmail } from "@/lib/applications/to-student";
import { supabaseAdmin } from "@/lib/auth/supabase";
import type { AuthUser } from "@/lib/authz";
import { today } from "@/lib/db/applications";
import type { Tx } from "@/lib/db/client";
import {
  answerFacts,
  answersExport,
  answersOf,
  isAsked,
  openingBlocks,
  placeNow,
  placesOf,
  reregYears,
  waitingForm,
  type AnswersPick,
  type Next,
  type Place,
  type PlaceNow,
} from "@/lib/db/reregistration";
import { numberConflict } from "@/lib/db/review";
import {
  academicYear,
  application,
  area,
  enrolment,
  exportLog,
  family,
  feePlan,
  grade,
  reRegistration,
  student,
} from "@/lib/db/schema";
import { withActor } from "@/lib/db/with-actor";
import { yearsOf, type InstitutionYear } from "@/lib/db/years";
import { emailOn } from "@/lib/email/mailer";
import { renderList, type ExportFormat } from "@/lib/export";
import { formatDate, formatYear } from "@/lib/format";
import { processPhoto } from "@/lib/uploads/photo";
import { documentParts } from "@/lib/validators/documents";
import type {
  NotComingInput,
  RemindInput,
  ReRegisterInput,
  StaysInput,
  WindowInput,
} from "@/lib/validators/reregistration";
import { yearBefore } from "@/lib/years";
import { insertForm, PHOTO_ERROR, photoPathFor } from "./applications";
import { sendEmail } from "./email";
import { syncSiblingDiscount } from "./fees";
import { lockAdmissionNo, lockForm, type Form } from "./form";
import { settleAnswer } from "./siblings";
import { docColumns, dropParts, joinDocuments, removeDocuments, storeDocuments } from "./uploads";

type Refusal = { ok: false; error: { code: string; message: string; fields?: Record<string, string> } };
export type ReregResult = { ok: true } | Refusal;
const ok: ReregResult = { ok: true };
const fail = (code: string, message: string): Refusal => ({ ok: false, error: { code, message } });
const invalid = (field: string, message: string): Refusal => ({
  ok: false,
  error: { code: "invalid", message, fields: { [field]: message } },
});
const BUSY = fail("busy", "Someone else saved at the same moment. Try again.");

/**
 * The year re-registered for, locked: a mark, a save of the window and the daily run of one institution wait for each
 * other. Read again under the lock, since the window may have opened meanwhile.
 */
async function lockWindow(tx: Tx, yearId: string) {
  const [w] = await tx
    .select({
      opens: academicYear.reregOpens,
      closes: academicYear.reregCloses,
      openedAt: academicYear.reregOpenedAt,
    })
    .from(academicYear)
    .where(eq(academicYear.id, yearId))
    .for("no key update");
  return w!;
}

/**
 * "Stays in the same grade" or "Moves up" (Y2), until next year's place is approved; from then on the office corrects
 * the grade on the form's page. The child is asked for the grade and the year this leaves them with, so the fees follow.
 */
export async function setStays(actorId: string, { enrolmentId, stays, note }: StaysInput, day = today()) {
  return withActor(actorId, "rereg_stays", async (tx): Promise<ReregResult> => {
    const gone = fail("not_found", "This student has no place in this school year.");
    const [e] = await tx
      .select({ studentId: enrolment.studentId, institutionId: enrolment.institutionId })
      .from(enrolment)
      .where(eq(enrolment.id, enrolmentId));
    if (!e) return gone;
    const { now, next } = await reregYears(e.institutionId, day, tx);
    if (!now) return gone;
    if (!next)
      return fail(
        "no_next_year",
        `There is no school year after ${formatYear(now.label)} yet. The super admin adds it in Masters.`,
      );
    await lockWindow(tx, next.id);
    const p = await lockPlace(tx, now, enrolmentId);
    if (!p) return gone;
    if (p === "moved") return BUSY;
    if (p.placed)
      return fail(
        "approved",
        "Next year's place is approved already. The office corrects the grade on the form's page.",
      );
    if (p.answer === "not_coming_back")
      return fail("answered", "The parent has answered that this student is not coming back.");
    if (stays === !!p.staysAt) return ok;
    const goal = stays ? p.again : p.up;
    if (p.answer) {
      if (!goal?.year)
        return fail(
          "answered",
          "The parent has re-registered this student already. Without the mark there is no grade to go to next year.",
        );
      const moved = await moveForm(tx, actorId, p, goal);
      if (!moved.ok) return moved;
    }
    if (stays) {
      const mark = {
        academicYearId: goal!.year!.id, // its own institution's next year, which there is
        institutionId: goal!.institutionId,
        staysBy: actorId,
        staysAt: sql`now()`,
        staysNote: note,
      };
      if (p.rowId) await tx.update(reRegistration).set(mark).where(eq(reRegistration.id, p.rowId));
      else await tx.insert(reRegistration).values({ ...mark, studentId: p.studentId, enrolmentId });
    } else if (p.askedAt && goal?.year) {
      await tx
        .update(reRegistration)
        .set({
          academicYearId: goal.year.id,
          institutionId: goal.institutionId,
          staysBy: null,
          staysAt: null,
          staysNote: null,
        })
        .where(eq(reRegistration.id, p.rowId!));
    } else {
      // only the mark was known of the child, or they finish now and are asked nothing
      await tx.delete(reRegistration).where(eq(reRegistration.id, p.rowId!));
    }
    return ok;
  });
}

/**
 * The child's place, read under the locks an approval takes, in its order: the form that waits, the admission number,
 * the student. "moved": another form came to wait meanwhile, which is not locked.
 */
export async function lockPlace(
  tx: Tx,
  now: InstitutionYear,
  enrolmentId: string,
  which?: PlaceNow["which"],
): Promise<Place | "moved" | undefined> {
  const [seen] = await placesOf(now, tx, enrolmentId, which);
  if (!seen) return;
  const form = waitingForm(seen);
  if (form) await lockForm(tx, form);
  await lockAdmissionNo(tx, seen.admissionNo);
  await tx.select({ id: student.id }).from(student).where(eq(student.id, seen.studentId)).for("update");
  const [p] = await placesOf(now, tx, enrolmentId, which);
  return p && ![form, null].includes(waitingForm(p)) ? "moved" : p;
}

/** The program a grade belongs to. */
const programOf = async (tx: Tx, gradeId: string) =>
  (await tx.select({ id: grade.programId }).from(grade).where(eq(grade.id, gradeId)))[0]!.id;

/**
 * A mark set or taken off while the parent's form waits (Y2, beside "Re-registered"): the form goes to the grade, the
 * institution and the year it is for now, and its fees with it. At another institution the area is the one of the same
 * name (`areaId`: the one just chosen), and what the office had changed in the fees starts again from that
 * institution's own.
 */
async function moveForm(
  tx: Tx,
  actorId: string,
  p: Place,
  goal: Next,
  areaId?: string,
  admissionDate = goal.year!.startDate,
): Promise<ReregResult> {
  const id = waitingForm(p);
  if (!id) return fail("decided", "The office has rejected the form the parent sent. Speak to the office first.");
  const a = (await lockForm(tx, id))!;
  const year = goal.year!;
  const to = { gradeId: goal.gradeId, programId: await programOf(tx, goal.gradeId) };
  if (goal.institutionId === a.institutionId && year.id === a.academicYearId) {
    await tx
      .update(application)
      .set({ ...to, version: sql`${application.version} + 1` })
      .where(eq(application.id, id));
    if (a.feePlanId)
      await tx
        .update(feePlan)
        .set({ gradeId: goal.gradeId, version: sql`${feePlan.version} + 1` })
        .where(eq(feePlan.id, a.feePlanId));
    return ok;
  }
  const [own] = await tx.select({ name: area.name }).from(area).where(eq(area.id, a.areaId));
  const [there] = await tx
    .select({ id: area.id })
    .from(area)
    .where(
      areaId
        ? eq(area.id, areaId)
        : and(eq(area.institutionId, goal.institutionId), eq(area.name, own!.name), eq(area.isActive, true)),
    );
  if (!there)
    return fail("no_area", `${goal.institution} has no area ${own!.name} yet. The super admin adds it in Masters.`);
  const [moved] = await tx
    .update(application)
    .set({
      ...to,
      institutionId: goal.institutionId,
      academicYearId: year.id,
      areaId: there.id,
      admissionDate,
      feePlanId: null,
      version: sql`${application.version} + 1`,
    })
    .where(eq(application.id, id))
    .returning();
  if (a.feePlanId) await tx.delete(feePlan).where(eq(feePlan.id, a.feePlanId));
  // a parent who answers again is no member of staff: the discount is the officer's who verified it
  await syncSiblingDiscount(tx, a.siblingVerifiedBy ?? actorId, moved!, a.siblingVerdict === "verified");
  return ok;
}

/** Asks every child of this year who is to be asked and has not been: the question stands from now, and its mail waits. */
async function ask(tx: Tx, now: InstitutionYear) {
  const due = (await placesOf(now, tx)).filter((p) => isAsked(p) && !p.askedAt && p.next?.year);
  if (!due.length) return;
  const at = sql`now()`;
  await tx
    .insert(reRegistration)
    .values(
      due.map((p) => ({
        studentId: p.studentId,
        enrolmentId: p.enrolmentId,
        academicYearId: p.next!.year!.id,
        institutionId: p.next!.institutionId,
        askedAt: at,
        mailQueuedAt: at,
      })),
    )
    // one marked to stay has a row for that year already
    .onConflictDoUpdate({
      target: [reRegistration.studentId, reRegistration.academicYearId],
      set: { askedAt: at, mailQueuedAt: at },
    });
}

/** What the first day does, once: the year is ticked open to the parent form (Y1), and the parents are asked. */
async function open(tx: Tx, now: InstitutionYear, yearId: string) {
  await tx
    .update(academicYear)
    .set({ openOnForm: true, reregOpenedAt: sql`now()` })
    .where(eq(academicYear.id, yearId));
  await ask(tx, now);
}

/**
 * Y1's window: opens re-registration for the next year on a first day, or changes its dates. The first day is fixed once
 * it has come, the last until it has passed. A first day of today opens it at once.
 */
export async function saveWindow(actorId: string, { institutionId, opens, closes }: WindowInput, day = today()) {
  return withActor(actorId, "rereg_window", async (tx): Promise<ReregResult> => {
    const { now, next } = await reregYears(institutionId, day, tx);
    if (!now || !next)
      return fail("no_next_year", "There is no next school year yet. The super admin adds it under Academic years.");
    const w = await lockWindow(tx, next.id);
    if (w.openedAt) {
      if (w.closes! < day)
        return fail("closed", "The last day has passed. The office can still answer for a parent who calls.");
      if (opens !== w.opens)
        return fail("opened", "Re-registration has opened already, so only its last day can still change.");
    } else {
      if (opens < day) return fail("past", "The first day cannot be before today.");
      const why = await openingBlocks(now, await placesOf(now, tx), tx);
      if (why.length) return fail("not_ready", `It cannot be opened yet. ${why.join(" ")}`);
    }
    if (closes < opens || closes < day)
      return fail("order", `The last day cannot be before ${closes < opens ? "the first" : "today"}.`);
    if (closes > now.endDate)
      return fail("late", `The last day cannot be after ${formatDate(now.endDate)}, when this school year ends.`);
    await tx.update(academicYear).set({ reregOpens: opens, reregCloses: closes }).where(eq(academicYear.id, next.id));
    if (!w.openedAt && opens === day) await open(tx, now, next.id);
    return ok;
  });
}

/**
 * The daily run: every window whose first day has come opens, once, and until its last day whoever got a place this
 * year since is asked too. One that can no longer open (its fees were taken away since) stays closed and fails the run,
 * so it is heard of; the others go on.
 */
export async function openDue(day = today()) {
  const years = await yearsOf(null);
  const stuck: string[] = [];
  for (const next of years.filter((y) => y.reregOpens && y.reregOpens <= day && y.reregCloses! >= day)) {
    const now = yearBefore(
      years.filter((y) => y.institutionId === next.institutionId),
      next,
    );
    if (!now) continue;
    await withActor(null, "rereg_open", async (tx) => {
      const w = await lockWindow(tx, next.id);
      if (!w.opens || w.opens > day || w.closes! < day) return; // moved since it was read
      if (w.openedAt) return ask(tx, now);
      const why = await openingBlocks(now, await placesOf(now, tx), tx);
      if (why.length) stuck.push(...why);
      else await open(tx, now, next.id);
    });
  }
  if (stuck.length) throw new Error(`Re-registration could not open. ${stuck.join(" ")}`);
}

const REASON = "rereg_mail";
/** The form is approved, and the place it made still stands. */
const letterDue = sql`exists (select 1 from enrolment e where e.application_id = ${reRegistration.applicationId}
  and e.status in ('approved', 'enrolled'))`;
/**
 * What waits in the one queue of mail (stage 5, decision 8): since when, and when it went or is being sent. The
 * opening's two days serve the letter once the child's form is approved among many (`letterWaits`): the question is
 * answered by then.
 */
const QUEUE = {
  rereg_open: { queued: "mailQueuedAt", went: "mailedAt", only: not(letterDue) },
  rereg_reminder: { queued: "reminderQueuedAt", went: "remindedAt", only: sql`true` },
  approved: { queued: "mailQueuedAt", went: "mailedAt", only: letterDue },
} as const;
type Queued = keyof typeof QUEUE;

/** Waits to be sent, and no run is sending it: one that died between its claim and its send lets go after an hour. */
const waits = (kind: Queued) => {
  const q = QUEUE[kind];
  const [queued, went] = [reRegistration[q.queued], reRegistration[q.went]];
  return sql`(${queued} is not null and (${went} is null or ${went} < ${queued} or ${went} < now() - interval '1 hour')
    and ${q.only})`;
};

/**
 * The family that has waited longest, with the children its mail names (a letter: the one child), claimed before it is
 * sent. A run beside this one passes the family it holds; no children: that run has just taken them. `was`: when the
 * same mail went before, for one that does not go now.
 */
const claim = (kind: Queued) =>
  withActor(null, REASON, async (tx) => {
    const { queued, went } = QUEUE[kind];
    const waiting = sql`from ${reRegistration} join ${student} on ${student.id} = ${reRegistration.studentId}
      where ${student.familyId} = ${family.id} and ${waits(kind)}`;
    const [f] = await tx
      .select({ id: family.id })
      .from(family)
      .where(sql`exists (select 1 ${waiting})`)
      .orderBy(sql`(select min(${reRegistration[queued]}) ${waiting})`, family.id)
      .limit(1)
      .for("update", { skipLocked: true });
    if (!f) return null;
    const rows = await tx
      .select({ id: reRegistration.id, applicationId: reRegistration.applicationId, was: reRegistration[went] })
      .from(reRegistration)
      .where(
        and(
          waits(kind),
          inArray(
            reRegistration.studentId,
            tx.select({ id: student.id }).from(student).where(eq(student.familyId, f.id)),
          ),
        ),
      )
      .orderBy(asc(reRegistration[queued]), asc(reRegistration.id))
      .limit(kind === "approved" ? 1 : 100)
      .for("update");
    if (rows.length)
      await tx
        .update(reRegistration)
        .set({ [went]: sql`now()` })
        .where(
          inArray(
            reRegistration.id,
            rows.map((r) => r.id),
          ),
        );
    return { familyId: f.id, rows };
  });
type Claimed = NonNullable<Awaited<ReturnType<typeof claim>>>;

/**
 * What became of a claimed mail: it went, it waits again at the back, or there was nothing to send. A row whose form was
 * approved meanwhile is the letter's by now (`letterWaits` has emptied one of its two days) and stays as it is.
 */
const settle = (kind: Queued, rows: Claimed["rows"], end: "sent" | "again" | "none") =>
  withActor(null, REASON, async (tx) => {
    const { queued, went } = QUEUE[kind];
    for (const r of rows)
      await tx
        .update(reRegistration)
        .set({ [queued]: end === "again" ? sql`now()` : null, ...(end !== "sent" && { [went]: r.was }) })
        .where(and(eq(reRegistration.id, r.id), isNotNull(reRegistration[queued]), isNotNull(reRegistration[went])));
  });

/**
 * Sends one kind of re-registration's mails, one to a family for all its children (a letter: one for each child), while
 * the run has mails left. The first one the mailbox refuses ends them for this run and waits at the back. Safe to run
 * twice at once.
 */
async function sendWaiting(kind: Queued, run: { left: number }) {
  let sent = 0;
  if (!emailOn()) return sent;
  while (run.left > 0) {
    const next = await claim(kind);
    if (!next) break;
    const { familyId, rows } = next;
    if (!rows.length) continue;
    const r = await sendEmail(
      kind === "approved"
        ? { kind, applicationId: rows[0]!.applicationId! }
        : { kind, familyId, ids: rows.map((x) => x.id) },
      null,
    );
    // no mail: nobody to write to, every child answered since, or the last day passed
    await settle(kind, rows, r.state === "failed" ? "again" : r.state === "sent" ? "sent" : "none");
    if (r.state === "failed") break;
    if (r.state !== "sent") continue;
    sent++;
    run.left -= r.sent.length;
  }
  return sent;
}
/** The opening's question (Y1), the letters of "Approve n chosen" (Y6) and the office's reminders (Y5). */
export const sendOpenings = (run: { left: number }) => sendWaiting("rereg_open", run);
export const sendLetters = (run: { left: number }) => sendWaiting("approved", run);
export const sendReminders = (run: { left: number }) => sendWaiting("rereg_reminder", run);

/** An answer was approved: among many its letter waits for its turn in the queue, alone it goes at once. */
export const letterWaits = (tx: Tx, applicationId: string, waiting: boolean) =>
  tx
    .update(reRegistration)
    .set({ mailQueuedAt: waiting ? sql`now()` : null, ...(waiting && { mailedAt: null }) })
    .where(eq(reRegistration.applicationId, applicationId));

/**
 * "Remind all" (Y5): every child of the institution's list whose parent was asked and has not answered. The mails take
 * their turn in the queue, one to a family. One that waits already, or went today, is not sent again.
 */
export async function remindAll(actorId: string, { institutionId }: RemindInput, day = today()) {
  return withActor(actorId, "rereg_remind", async (tx): Promise<ReregResult & { message?: string }> => {
    const { now, next } = await reregYears(institutionId, day, tx);
    const w = next && (await lockWindow(tx, next.id));
    if (!now || !w?.openedAt) return fail("not_open", "Re-registration is not open.");
    if (w.closes! < day)
      return fail("closed", "The last day has passed, so parents can no longer answer. Call them and answer for them.");
    const asked = answersOf(await placesOf(now, tx)).not_answered.filter((p) => p.askedAt);
    const due = asked.filter((p) => !p.reminderQueuedAt && (!p.remindedAt || today(p.remindedAt) < day));
    if (!due.length)
      return fail("nobody", asked.length ? "They were all reminded today already." : "Nobody is left to remind.");
    await tx
      .update(reRegistration)
      .set({ reminderQueuedAt: sql`now()` })
      .where(
        inArray(
          reRegistration.id,
          due.map((p) => p.rowId!),
        ),
      );
    const n = due.length;
    return { ok: true, message: `The parents of ${n} ${n === 1 ? "student" : "students"} will be reminded by email.` };
  });
}

/** Y5's Export, recorded in export_log like every staff export (standards §1.6). */
export async function exportAnswers(user: AuthUser, pick: AnswersPick, format: ExportFormat, day = today()) {
  const list = await answersExport(user, pick, day);
  if (!list) return null;
  const file = await renderList(format, list);
  await withActor(user.id, "export", (tx) =>
    tx.insert(exportLog).values({
      actorUserId: user.id,
      what: "rereg_answers",
      filters: { ...pick, format },
      rowCount: list.rows.length,
    }),
  );
  return file;
}

/**
 * What the office corrects on an answer's form (screen 5) counts as changed, since approval writes nothing else on the
 * record; a new address is held as the parent's own is.
 */
export async function answerCorrected(tx: Tx, was: Form, patch: Partial<Form>) {
  const [r] = await tx
    .select({ id: reRegistration.id, changed: reRegistration.changed, home: family.villaDetails })
    .from(reRegistration)
    .innerJoin(student, eq(student.id, reRegistration.studentId))
    .innerJoin(family, eq(family.id, student.familyId))
    .where(eq(reRegistration.applicationId, was.id));
  if (!r) return;
  // the section is saved whole: an address the office left as it was may have been given up since (`dropHeldHomes`)
  const villa = patch.villaDetails === was.villaDetails ? undefined : patch.villaDetails;
  await tx
    .update(reRegistration)
    .set({
      changed: correctedSections(r.changed ?? [], was, patch),
      ...(villa !== undefined && { heldAddress: villa === r.home ? null : villa }),
    })
    .where(eq(reRegistration.id, r.id));
}

/** The family's home has changed: the ones its answers hold for next year are older words (gap 7). */
export const dropHeldHomes = (tx: Tx, familyId: string) =>
  tx
    .update(reRegistration)
    .set({ heldAddress: null })
    .where(
      and(
        isNotNull(reRegistration.heldAddress),
        inArray(
          reRegistration.studentId,
          tx.select({ id: student.id }).from(student).where(eq(student.familyId, familyId)),
        ),
      ),
    );

/** The child's place that is given up or back, and the one of the year before it, if it stands and is not over. */
async function twoPlaces(tx: Tx, enrolmentId: string) {
  const places = () =>
    tx
      .select({ e: enrolment, start: academicYear.startDate })
      .from(enrolment)
      .innerJoin(academicYear, eq(academicYear.id, enrolment.academicYearId))
      .$dynamic();
  const [own] = await places().where(eq(enrolment.id, enrolmentId));
  const [before] = await places()
    .where(
      and(
        eq(enrolment.studentId, own!.e.studentId),
        inArray(enrolment.status, ["approved", "enrolled"]),
        lt(academicYear.startDate, own!.start),
        gte(academicYear.endDate, today()),
      ),
    )
    .orderBy(desc(academicYear.startDate))
    .limit(1);
  return { own: own!.e, before: before?.e };
}

/**
 * Next year's place alone is withdrawn (Y6, gap 4): the answer is "Not coming back" with the withdrawal's reason, so the
 * year end counts the child there. A child who leaves now has no other place standing, and nothing is recorded.
 */
export async function placeGivenUp(tx: Tx, actorId: string, enrolmentId: string, reason: string) {
  const { own, before } = await twoPlaces(tx, enrolmentId);
  if (!before) return;
  const answer = {
    answer: "not_coming_back" as const,
    reason,
    saidSo: null,
    answeredBy: actorId,
    answeredAt: sql`now()`,
    mailQueuedAt: null, // the letter of a place that is gone
  };
  await tx
    .insert(reRegistration)
    .values({
      ...answer,
      studentId: own.studentId,
      academicYearId: own.academicYearId,
      institutionId: own.institutionId,
      enrolmentId: before.id,
    })
    .onConflictDoUpdate({ target: [reRegistration.studentId, reRegistration.academicYearId], set: answer });
}

/** The same place given back: the child is re-registered again, by the form the place came from if an answer made it. */
export async function placeGivenBack(tx: Tx, actorId: string, enrolmentId: string) {
  const { own } = await twoPlaces(tx, enrolmentId);
  const of = and(
    eq(reRegistration.studentId, own.studentId),
    eq(reRegistration.academicYearId, own.academicYearId),
    eq(reRegistration.answer, "not_coming_back"),
  );
  const [r] = await tx.select({ applicationId: reRegistration.applicationId }).from(reRegistration).where(of);
  if (!r) return;
  const again = r.applicationId !== null && r.applicationId === own.applicationId;
  await tx
    .update(reRegistration)
    .set({
      answer: again ? "re_register" : null,
      reason: null,
      saidSo: null,
      answeredBy: again ? actorId : null,
      answeredAt: again ? sql`now()` : null,
    })
    .where(of);
}

/** Who answers: the family's own login or, with who said so and how, the office for a parent who calls (Y5). */
export type Answering = { userId: string; saidSo?: string };

/**
 * The child an answer is for, locked, or why there is none: a parent answers from the first day to the last and until
 * next year's place is approved; the office also after the last day, for a child who waits after the year's end (gap 6)
 * and, with `to`, for one who left and comes back (Y10).
 */
async function toAnswer(
  tx: Tx,
  by: Answering,
  enrolmentId: string,
  day: string,
  to?: string,
): Promise<{ ok: true; place: Place; waits: boolean; left: boolean } | Refusal> {
  const office = by.saidSo !== undefined;
  const notAsked = fail("not_asked", "Re-registration is not open for this child.");
  const seen = await placeNow(enrolmentId, day, tx, office ? to : undefined);
  if (!seen) return notAsked;
  // shared, so that many parents answer at once, but never while the window is saved or opened
  const [w] = seen.window
    ? await tx
        .select({ openedAt: academicYear.reregOpenedAt, closes: academicYear.reregCloses })
        .from(academicYear)
        .where(eq(academicYear.id, seen.window.id))
        .for("share")
    : [];
  const place = await lockPlace(tx, seen.now, enrolmentId, seen.which);
  if (!place) return notAsked;
  if (place === "moved") return BUSY;
  if (place.placed)
    return fail(
      "approved",
      office
        ? "Next year's place is approved already. Withdraw it on the student's page."
        : "Next year's place is approved already. Please call the school.",
    );
  if (seen.waits || seen.left) {
    if (!office) return fail("closed", "The school year is over. Please call the school.");
    return place.next?.year
      ? { ok: true, place, waits: seen.waits, left: seen.left }
      : fail("no_next_year", "There is no school year to go to yet. The super admin adds it in Masters.");
  }
  if (!w!.openedAt || !place.next?.year || (!office && !place.askedAt)) return notAsked;
  const { open } = questionState({ ...place, closes: w!.closes! }, day);
  if (!office && !open)
    return day > w!.closes!
      ? fail("closed", `The last day was ${formatDate(w!.closes!)}. Please call the school.`)
      : fail("decided", "The school has looked at your answer already. Please call the school.");
  return { ok: true, place, waits: false, left: false };
}

/** Writes the answer on the child's row, which one the office answers for before any question went out may not have. */
async function saveAnswer(tx: Tx, by: Answering, p: Place, answer: Partial<typeof reRegistration.$inferInsert>) {
  const goal = { academicYearId: p.next!.year!.id, institutionId: p.next!.institutionId };
  const set = {
    ...answer,
    // the row goes where the child goes now; beside a form that was taken back it stays with that form's year
    ...((answer.applicationId || !p.applicationId) && goal),
    saidSo: by.saidSo ?? null,
    answeredBy: by.userId,
    answeredAt: sql`now()`,
  };
  if (p.rowId)
    await tx
      .update(reRegistration)
      .set({ ...set, askedAt: sql`coalesce(${reRegistration.askedAt}, now())` })
      .where(eq(reRegistration.id, p.rowId));
  else
    await tx.insert(reRegistration).values({
      ...set,
      ...goal,
      studentId: p.studentId,
      enrolmentId: p.enrolmentId,
      askedAt: sql`now()`,
    });
}

/** What the page shows, as the form keeps it. */
const pageColumns = (v: ReregValues) => ({
  email: v.email,
  areaId: v.areaId,
  villaDetails: v.villaDetails,
  transportOptIn: v.transportOptIn,
  pickupPoint: v.pickupPoint,
  medicalInfo: v.healthConditions ?? "NIL",
  healthAllergies: v.healthAllergies,
  healthMedication: v.healthMedication,
  emiratesId: v.emiratesId,
  emiratesIdValidTo: v.emiratesIdValidTo,
});

/**
 * "Re-register" (Y4): an ordinary admission form for next year, filled in from the record with what the page changed,
 * at the institution the child goes to. One that waits already takes the new answers. The form carries the child's own
 * number and next year's first day, which nobody has to type; the new home and its pin are held on the
 * re-registration, so this year's address, bus and fees stay as they are. `emiratesId`: the staged files of a new one.
 * `to`: the grade and year the office chose for a child who left and comes back (Y10).
 */
export async function reRegister(
  by: Answering,
  { enrolmentId, version, pin, to: chosen, ...input }: ReRegisterInput,
  files: { photo?: Buffer | null; emiratesId?: string[] } = {},
  day = today(),
): Promise<ReregResult> {
  const jpeg = files.photo ? await processPhoto(files.photo) : null; // decode before opening a transaction
  if (jpeg && !jpeg.ok) return invalid("photo", PHOTO_ERROR[jpeg.reason]);
  // the files live under the form's id, so it is settled first; a form that came to wait since refuses below
  const to = by.saidSo === undefined ? undefined : chosen;
  const before = (await placeNow(enrolmentId, day, undefined, to))?.place;
  const waiting = before ? waitingForm(before) : null;
  const id = waiting ?? crypto.randomUUID();
  const photoPath = jpeg?.ok ? photoPathFor(id, jpeg.jpeg) : null;
  const parts = { ...documentParts.parse(undefined), emiratesId: files.emiratesId ?? [] };
  const joined = await joinDocuments(`applications/${id}`, parts);
  if (!joined.ok) return invalid(joined.field, joined.message);
  const [doc] = joined.docs;

  let own: Form | undefined; // the form that waited: an upload of the same content writes over its file
  let uploaded = false;
  let stored = false;
  const undo = async () => {
    if (uploaded && photoPath !== own?.photoPath) await supabaseAdmin().storage.from("photos").remove([photoPath!]);
    if (stored && doc!.path !== own?.emiratesIdDocPath) await removeDocuments([doc!.path]);
  };
  let result: ReregResult;
  try {
    result = await withActor(by.userId, "rereg_answer", async (tx): Promise<ReregResult> => {
      const at = await toAnswer(tx, by, enrolmentId, day, to);
      if (!at.ok) return at;
      const { place: p } = at;
      if (waitingForm(p) !== waiting) return BUSY;
      const goal = p.next!;
      const year = goal.year!;
      // that year has begun: one who waited, or comes back, has no fees of it before the month this is answered in (Y9)
      const admissionDate = (at.left || at.waits) && year.startDate < day ? day : year.startDate;
      const f = await answerFacts(p, tx);
      own = f.form ?? undefined;
      if ((own?.version ?? 0) !== version)
        return fail("stale", "This answer has changed since you opened the page. Reload the page to see it.");

      const email = loginEmail(input.email);
      const [taken] = await tx
        .select({ id: family.id })
        .from(family)
        .where(and(eq(family.loginEmail, email), ne(family.id, f.family.id)));
      if (taken) return invalid("email", "This email cannot be used here. Use another one, or call the school.");
      const chosen = f.areas.find((a) => a.id === input.areaId);
      if (!chosen || (!chosen.isActive && ![f.record.areaId, f.form?.areaId].includes(chosen.id)))
        return invalid("areaId", "Choose an area from the list.");
      if (!f.parents.length)
        return fail("no_parent", "The school has no parent's name on record for this child. Please call the school.");
      // only a parent on record has numbers to change: the page shows no other
      const has = (relation: "father" | "mother") => f.parents.some((g) => g.relation === relation);
      const v: ReregValues = {
        ...input,
        email,
        // never cleared: the page asks for a new card, and for its number only when there is none on record
        emiratesId: input.emiratesId ?? f.values.emiratesId,
        emiratesIdValidTo: input.emiratesIdValidTo ?? f.values.emiratesIdValidTo,
        ...(!has("father") && { fatherMobile: null, fatherWhatsapp: null, fatherEmail: null }),
        ...(!has("mother") && { motherMobile: null, motherWhatsapp: null, motherEmail: null }),
      };
      const was = f.form ?? { ...f.values, mobile: f.child.mobile, whatsapp: f.child.whatsapp };
      const mobile = childNumber(was.mobile, [
        { was: was.fatherMobile, now: v.fatherMobile },
        { was: was.motherMobile, now: v.motherMobile },
      ]);
      if (!mobile) return fail("no_mobile", "Give the mobile number of one parent, so that the school can call.");
      const conflict = await numberConflict(tx, {
        no: p.admissionNo,
        admissionType: "re_registration",
        yearId: year.id,
        formId: id,
      });
      if (conflict)
        return fail(
          conflict.code,
          by.saidSo === undefined
            ? "The school has another form or place of this child for next year. Please call the school."
            : conflict.message,
        );

      if (jpeg?.ok && photoPath) {
        const { error } = await supabaseAdmin()
          .storage.from("photos")
          .upload(photoPath, jpeg.jpeg, { contentType: "image/jpeg", upsert: true });
        if (error) return invalid("photo", "We could not store the photo. Please try again.");
        uploaded = true;
      }
      if (doc) {
        if (!(await storeDocuments(joined.docs, own?.emiratesIdDocPath ? [own.emiratesIdDocPath] : [])))
          return invalid("doc.emiratesId", "We could not store the document. Please try again.");
        stored = true;
      }

      const page = {
        ...pageColumns(v),
        mobile,
        whatsapp:
          was.whatsapp &&
          childNumber(was.whatsapp, [
            { was: was.fatherWhatsapp, now: v.fatherWhatsapp },
            { was: was.motherWhatsapp, now: v.motherWhatsapp },
          ]),
        fatherMobile: v.fatherMobile,
        fatherWhatsapp: v.fatherWhatsapp,
        fatherEmail: v.fatherEmail,
        motherMobile: v.motherMobile,
        motherWhatsapp: v.motherWhatsapp,
        motherEmail: v.motherEmail,
        ...(photoPath && { photoPath }),
        ...docColumns(joined.docs),
      };
      if (f.form) {
        if (!f.fits || (at.left && f.form.gradeId !== goal.gradeId))
          await moveForm(tx, by.userId, p, goal, v.areaId, admissionDate);
        // what the office corrected on the form besides, its fees and its sibling check stay; so does the day it was
        // first sent: approval looks for a change of this year's bus since then (`checkNextYear`)
        await tx
          .update(application)
          .set({
            ...page,
            status: "submitted",
            version: sql`${application.version} + 1`,
          })
          .where(eq(application.id, id));
      } else {
        const office = by.saidSo !== undefined;
        await insertForm(tx, {
          ...formFromStudent(f.child, f.parents),
          ...page,
          id,
          academicYearId: year.id,
          institutionId: goal.institutionId,
          programId: await programOf(tx, goal.gradeId),
          gradeId: goal.gradeId,
          admissionType: "re_registration",
          admissionDate,
          source: office ? "manual" : "public_form",
          submittedByUserId: office ? by.userId : null,
          siblingClaimed: f.sibling !== null,
          siblingClaimText: f.sibling !== null ? (f.siblingClaim ?? "Sibling discount given this year") : null,
        });
      }
      // a brother or sister may have next year's place already
      await settleAnswer(tx, (await lockForm(tx, id))!);
      await saveAnswer(tx, by, p, {
        answer: "re_register",
        reason: null,
        applicationId: id,
        changed: changedSections(f.record, v, {
          pin: pin !== null,
          photo: !!(photoPath ?? f.form?.photoPath),
          emiratesId: !!(doc ?? f.form?.emiratesIdDocPath),
          own: (f.child.mobile !== null && mobile !== f.child.mobile) || page.whatsapp !== f.child.whatsapp,
        }),
        heldAddress: v.villaDetails === f.family.villaDetails ? null : v.villaDetails,
        heldPinLat: pin?.lat ?? null,
        heldPinLng: pin?.lng ?? null,
      });
      return ok;
    });
  } catch (e) {
    await undo();
    throw e;
  }
  if (!result.ok) {
    await undo();
    return result;
  }
  // after the commit: a failed save keeps the old files
  if (uploaded && own?.photoPath && own.photoPath !== photoPath)
    await supabaseAdmin().storage.from("photos").remove([own.photoPath]);
  if (stored && own?.emiratesIdDocPath && own.emiratesIdDocPath !== doc!.path)
    await removeDocuments([own.emiratesIdDocPath]);
  await dropParts(joined.docs);
  return result;
}

/**
 * "Not coming back" (Y3) with its reason. Nothing else changes until the year end; a form that waited is rejected, so
 * that the office does not approve it.
 */
export async function notComing(by: Answering, { enrolmentId, reason }: NotComingInput, day = today()) {
  return withActor(by.userId, "rereg_answer", async (tx): Promise<ReregResult> => {
    const at = await toAnswer(tx, by, enrolmentId, day);
    if (!at.ok) return at;
    if (at.waits) return fail("year_ended", "The school year is over. The institution admin decides this on Year end.");
    await answerNo(tx, by, at.place, reason, by.saidSo !== undefined);
    return ok;
  });
}

/** Writes "Not coming back" on a child who is locked; `staff`: whose sign-in may stand on the form as its reviewer. */
export async function answerNo(tx: Tx, by: Answering, p: Place, reason: string, staff: boolean) {
  const form = waitingForm(p);
  if (form)
    await tx
      .update(application)
      .set({
        status: "rejected",
        rejectionReason: "Not coming back",
        reviewedBy: staff ? by.userId : null, // staff only: a family's sign-in is none
        decidedAt: sql`now()`,
        version: sql`${application.version} + 1`,
      })
      .where(eq(application.id, form));
  await saveAnswer(tx, by, p, {
    answer: "not_coming_back",
    reason,
    changed: null,
    heldAddress: null,
    heldPinLat: null,
    heldPinLng: null,
  });
}

/** Retention: a rejected form is purged after a year, and "Re-register" is no answer without one. */
export async function letGoOfForms(tx: Tx, applicationIds: string[]) {
  const of = inArray(reRegistration.applicationId, applicationIds);
  await tx
    .update(reRegistration)
    .set({
      applicationId: null,
      answer: null,
      answeredBy: null,
      answeredAt: null,
      saidSo: null,
      changed: null,
      heldAddress: null,
      heldPinLat: null,
      heldPinLng: null,
    })
    .where(and(of, eq(reRegistration.answer, "re_register")));
  await tx.update(reRegistration).set({ applicationId: null }).where(of);
}
