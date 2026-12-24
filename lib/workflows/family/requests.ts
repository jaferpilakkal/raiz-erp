// What families ask and the answer (P3, P11; stage 4, task 3.5): the only writer of `family_request`. Lock order: the
// student's row, the family's row, the enrolments, then the request, which is ended last and only while it waits.
import { and, eq, inArray, isNull, sql } from "drizzle-orm";
import type { AuthUser } from "@/lib/authz";
import { childrenOf, holdersOf } from "@/lib/db/families";
import type { Tx } from "@/lib/db/client";
import { enrolment, familyRequest, guardian, student } from "@/lib/db/schema";
import { inScope, refreshDocumentsIn } from "@/lib/documents/refresh";
import type { AnswerChangeInput, AskChangeInput, DeclineChangeInput } from "@/lib/validators/families";
import { HEALTH_LEFT } from "@/lib/validators/students";
import { done, fail, run, type BooksResult, type Refusal } from "@/lib/workflows/books/run";
import { emptyFamily, lockFamily, markNewHome, saveFamily } from "./family";

const NOT_THERE = fail("not_found", "This request is not available to you.");
const ENDED = fail("ended", "This request has already been answered.");
const STALE = fail("stale", "Someone else saved this since you opened it. Reload the page to see it.");
const ONE_WAITS = "A request about this is waiting already.";

const ended = (actorId: string | null, outcome: "answered" | "declined" | "closed" | "taken_back") => ({
  outcome,
  answeredBy: actorId,
  answeredAt: sql`now()`,
});

/** Whether any of these students has a year that has not ended. */
export const atSchool = async (tx: Tx, studentIds: string[]) =>
  studentIds.length > 0 &&
  (
    await tx
      .select({ id: enrolment.id })
      .from(enrolment)
      .where(and(inArray(enrolment.studentId, studentIds), inArray(enrolment.status, ["approved", "enrolled"])))
      .limit(1)
  ).length > 0;

// No screen calls these two yet, and they check no right: the parent's action of stage 4 authorizes the family.

/** "Ask for a change" (P3): contacts, or one child's health. */
export async function askChange(actorId: string, input: AskChangeInput): Promise<BooksResult> {
  const { familyId, about, ask } = input;
  const studentId = input.about === "health" ? input.studentId : null;
  return run(
    actorId,
    "family",
    async (tx) => {
      await lockFamily(tx, familyId);
      const children = await childrenOf(familyId, tx);
      if (studentId && !children.includes(studentId)) return fail("not_found", "This child is not available to you.");
      if (!(await atSchool(tx, studentId ? [studentId] : children)))
        return fail("left", "No change can be asked for a child who has left.");
      await tx.insert(familyRequest).values({ familyId, studentId, about, ask, askedBy: actorId });
      return done;
    },
    { family_request_contacts_waiting: ONE_WAITS, family_request_health_waiting: ONE_WAITS },
  );
}

/** The parent takes a request back while it waits. */
export async function takeBackChange(
  actorId: string,
  { familyId, requestId }: { familyId: string; requestId: string },
): Promise<BooksResult> {
  return run(actorId, "family", async (tx) => {
    if ((await requestOf(tx, requestId))?.familyId !== familyId) return NOT_THERE;
    return end(tx, requestId, ended(actorId, "taken_back"));
  });
}

const requestOf = async (tx: Tx, id: string) =>
  (await tx.select().from(familyRequest).where(eq(familyRequest.id, id)))[0];

/** Ends a waiting request. One that ended meanwhile refuses, and so undoes what was saved with it. */
async function end(tx: Tx, id: string, values: ReturnType<typeof ended> & { answerReason?: string }) {
  const rows = await tx
    .update(familyRequest)
    .set(values)
    .where(and(eq(familyRequest.id, id), waiting))
    .returning({ id: familyRequest.id });
  return rows.length ? done : ENDED;
}

/** Takes the rows in the order above and says who may answer: the holders of the family, or of the child. */
async function open(tx: Tx, actor: AuthUser, requestId: string) {
  const [seen] = await tx.select().from(familyRequest).where(eq(familyRequest.id, requestId));
  if (!seen) return null;
  if (seen.studentId)
    await tx.select({ id: student.id }).from(student).where(eq(student.id, seen.studentId)).for("no key update");
  const family = await lockFamily(tx, seen.familyId);
  const holders = await holdersOf(actor, seen.studentId ? [seen.studentId] : await childrenOf(seen.familyId, tx), tx);
  return holders.length ? { family, holders } : null;
}

/**
 * "Save and answer": the values the office typed go into the record as the student page saves them, and the request
 * ends, both or neither. `institutionId` is the one the parent is told answered.
 */
export async function answerRequest(
  actor: AuthUser,
  input: AnswerChangeInput,
): Promise<{ ok: true; institutionId: string } | Refusal> {
  let institutionId = "";
  const result = await run(actor.id, "family", async (tx) => {
    const found = await open(tx, actor, input.requestId);
    if (!found) return NOT_THERE;
    const { family: f, holders } = found;
    // read again under the family's lock, which every answer takes
    const r = (await requestOf(tx, input.requestId))!;
    if (r.outcome) return ENDED;
    if (r.about !== input.about) return NOT_THERE;
    institutionId = holders[0]!;

    if (input.about === "health") {
      const { studentVersion, healthConditions, healthAllergies, healthMedication, healthNotes } = input;
      const [saved] = await tx
        .update(student)
        .set({
          healthConditions,
          healthAllergies,
          healthMedication,
          healthNotes,
          version: sql`${student.version} + 1`,
        })
        .where(and(eq(student.id, r.studentId!), eq(student.version, studentVersion), eq(student.status, "active")))
        .returning({ id: student.id });
      if (!saved) {
        const [now] = await tx.select({ status: student.status }).from(student).where(eq(student.id, r.studentId!));
        return now!.status === "active" ? STALE : fail("not_allowed", HEALTH_LEFT);
      }
      for (const id of holders) await refreshDocumentsIn(tx, inScope.student(saved.id, id), "change");
    } else {
      if (input.familyVersion !== f.version) return STALE;
      const onRecord = await tx
        .select({ relation: guardian.relation, fullName: guardian.fullName })
        .from(guardian)
        .where(eq(guardian.familyId, f.id));
      const changed = await saveFamily(tx, f.id, {
        villaDetails: input.villaDetails,
        // a parent not on record has no fields in the window
        parents: Object.fromEntries(
          onRecord.map((p) => [
            p.relation,
            {
              fullName: p.fullName,
              mobile: input[`${p.relation}Mobile`] ?? null,
              whatsapp: input[`${p.relation}Whatsapp`] ?? null,
              email: input[`${p.relation}Email`] ?? null,
            },
          ]),
        ),
      });
      if (input.villaDetails !== f.villaDetails) await markNewHome(tx, eq(student.familyId, f.id));
      if (changed) for (const id of holders) await refreshDocumentsIn(tx, inScope.family(f.id, id), "change");
    }
    return end(tx, r.id, ended(actor.id, "answered"));
  });
  return result.ok ? { ok: true, institutionId } : result;
}

/** The parent sees the reason. */
export async function declineRequest(
  actor: AuthUser,
  { requestId, reason }: DeclineChangeInput,
): Promise<{ ok: true; institutionId: string } | Refusal> {
  let institutionId = "";
  const result = await run(actor.id, "family", async (tx) => {
    const found = await open(tx, actor, requestId);
    if (!found) return NOT_THERE;
    institutionId = found.holders[0]!;
    return end(tx, requestId, { ...ended(actor.id, "declined"), answerReason: reason });
  });
  return result.ok ? { ok: true, institutionId } : result;
}

const waiting = isNull(familyRequest.outcome);

/** A family with no child left has no contacts to change. */
export async function closeContacts(tx: Tx, actorId: string | null, familyId: string) {
  await tx
    .update(familyRequest)
    .set(ended(actorId, "closed"))
    .where(and(eq(familyRequest.familyId, familyId), eq(familyRequest.about, "contacts"), waiting));
}

/**
 * A child who moved to another family, at an approval or by "Add a child": their waiting request goes with them, and a
 * family left without a child loses its login and its waiting Contacts request. For once the child is in the new one.
 */
export async function childMoved(tx: Tx, actorId: string, studentId: string, from: string, to: string) {
  await tx
    .update(familyRequest)
    .set({ familyId: to })
    .where(and(eq(familyRequest.studentId, studentId), waiting));
  if ((await childrenOf(from, tx)).length) return;
  await emptyFamily(tx, from);
  await closeContacts(tx, actorId, from);
}

/**
 * A child who left has no health left to change, and a family with no child at school no contacts: for the save that
 * takes the child out, beside the leave requests'.
 */
export async function closeChangesOf(tx: Tx, actorId: string | null, studentId: string) {
  if (await atSchool(tx, [studentId])) return;
  await tx
    .update(familyRequest)
    .set(ended(actorId, "closed"))
    .where(and(eq(familyRequest.studentId, studentId), waiting));
  const [s] = await tx.select({ familyId: student.familyId }).from(student).where(eq(student.id, studentId));
  if (!(await atSchool(tx, await childrenOf(s!.familyId, tx)))) await closeContacts(tx, actorId, s!.familyId);
}
