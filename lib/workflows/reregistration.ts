// Re-registration (stage 5, DR-49): who stays in the same grade (Y2), opening it (Y1) and the mails of the first day.
// This file is the one writer of `re_registration` (guard test).
import { and, eq, inArray, sql, type SQL } from "drizzle-orm";
import { today } from "@/lib/db/applications";
import type { Tx } from "@/lib/db/client";
import { isAsked, openingBlocks, placesOf, reregYears } from "@/lib/db/reregistration";
import { academicYear, enrolment, family, reRegistration, student } from "@/lib/db/schema";
import { withActor } from "@/lib/db/with-actor";
import { yearsOf, type InstitutionYear } from "@/lib/db/years";
import { emailOn } from "@/lib/email/mailer";
import { formatDate, formatYear } from "@/lib/format";
import type { StaysInput, WindowInput } from "@/lib/validators/reregistration";
import { yearBefore } from "@/lib/years";
import { sendEmail } from "./email";

export type ReregResult = { ok: true } | { ok: false; error: { code: string; message: string } };
const ok: ReregResult = { ok: true };
const fail = (code: string, message: string): ReregResult => ({ ok: false, error: { code, message } });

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
    // an approval of next year's place under way is waited for: it locks the student too
    await tx.select({ id: student.id }).from(student).where(eq(student.id, e.studentId)).for("update");
    const [p] = await placesOf(now, tx, enrolmentId);
    if (!p) return gone;
    if (p.placed)
      return fail(
        "approved",
        "Next year's place is approved already. The office corrects the grade on the form's page.",
      );
    if (p.answer) return fail("answered", "The parent has answered already. The office can change the answer.");
    if (stays === !!p.staysAt) return ok;
    const goal = stays ? p.again : p.up;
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
/** Waits to be sent, and no run is sending it: one that died between its claim and its send lets go after an hour. */
const waits = sql`${reRegistration.mailQueuedAt} is not null and (${reRegistration.mailedAt} is null
  or ${reRegistration.mailedAt} < ${reRegistration.mailQueuedAt} or ${reRegistration.mailedAt} < now() - interval '1 hour')`;

/**
 * The family that has waited longest, with the children its mail names, claimed before it is sent. A run beside this one
 * passes the family it holds; no children: that run has just taken them.
 */
const claim = () =>
  withActor(null, REASON, async (tx) => {
    const waiting = sql`from ${reRegistration} join ${student} on ${student.id} = ${reRegistration.studentId}
      where ${student.familyId} = ${family.id} and ${waits}`;
    const [f] = await tx
      .select({ id: family.id })
      .from(family)
      .where(sql`exists (select 1 ${waiting})`)
      .orderBy(sql`(select min(${reRegistration.mailQueuedAt}) ${waiting})`, family.id)
      .limit(1)
      .for("update", { skipLocked: true });
    if (!f) return null;
    const rows = await tx
      .update(reRegistration)
      .set({ mailedAt: sql`now()` })
      .where(
        and(
          waits,
          inArray(
            reRegistration.studentId,
            tx.select({ id: student.id }).from(student).where(eq(student.familyId, f.id)),
          ),
        ),
      )
      .returning({ id: reRegistration.id });
    return { familyId: f.id, ids: rows.map((r) => r.id) };
  });

const settle = (ids: string[], set: { mailQueuedAt: SQL | null; mailedAt?: null }) =>
  withActor(null, REASON, (tx) => tx.update(reRegistration).set(set).where(inArray(reRegistration.id, ids)));

/**
 * Sends the opening's mails, one to a family for all its children, while the run has mails left (stage 5, decision 8).
 * The first one the mailbox refuses ends them for this run and waits at the back. Safe to run twice at once.
 */
export async function sendOpenings(run: { left: number }) {
  let sent = 0;
  if (!emailOn()) return sent;
  while (run.left > 0) {
    const next = await claim();
    if (!next) break;
    if (!next.ids.length) continue;
    const r = await sendEmail({ kind: "rereg_open", ...next }, null);
    if (r.state === "failed") {
      await settle(next.ids, { mailQueuedAt: sql`now()`, mailedAt: null });
      break;
    }
    // nobody to write to, every child answered since, or the last day passed: nothing waits, and nothing went
    await settle(next.ids, r.state === "sent" ? { mailQueuedAt: null } : { mailQueuedAt: null, mailedAt: null });
    if (r.state !== "sent") continue;
    sent++;
    run.left -= r.sent.length;
  }
  return sent;
}
