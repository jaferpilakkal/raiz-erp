// Yearly appraisals (H10, §3.11): HR starts one, whoever the person's roles name fills it in, HR finishes it or sends it
// back. The only writer of `appraisal`; a raise on Finish is an ordinary salary line (§3.3).
import { eq } from "drizzle-orm";
import type { AuthUser } from "@/lib/authz";
import { stamp } from "@/lib/books/seen";
import { today } from "@/lib/db/applications";
import type { Tx } from "@/lib/db/client";
import { appraisalOf, heldBy, pointsOf, schoolOf, type AppraisalRow } from "@/lib/db/hr/appraisals";
import { salariesOf, type Salary } from "@/lib/db/hr/staff";
import { appraisal } from "@/lib/db/schema";
import { APPRAISAL_TEMPLATE, type AppraisalSnapshot } from "@/lib/documents/appraisal";
import { formatMonth } from "@/lib/format";
import { fills, type Mark } from "@/lib/hr/appraisal";
import type { FillAppraisalInput, FinishAppraisalInput, StartAppraisalInput } from "@/lib/validators/hr";
import { done, fail, run, type BooksResult } from "@/lib/workflows/books/run";
import { addSalary, lockStaff, NOT_THERE, STAFF_REFUSALS, STALE } from "./staff";

const REFUSALS = {
  ...STAFF_REFUSALS,
  appraisal_is_finished: "This appraisal is finished: it never changes. Start a new one.",
};
const GONE = fail("not_found", "This appraisal is not available to you. Somebody may have removed it.");
const OWN = fail("own", "Somebody else starts, finishes and removes your own appraisal.");

/** What the Finish dialog showed, so nobody finishes marks, or raises a salary, they have not seen. */
export const finishStamp = (a: AppraisalRow, salaries: Salary[]) =>
  stamp([a.state, a.marks, a.wentWell, a.improve, salaries]);

/** The appraisal as it is now, its person locked first; null when it is not there. */
async function lockAppraisal(tx: Tx, id: string) {
  const [at] = await tx.select({ employmentId: appraisal.employmentId }).from(appraisal).where(eq(appraisal.id, id));
  const m = at && (await lockStaff(tx, at.employmentId));
  const a = m && (await appraisalOf(id, tx));
  return a ? { m, a } : null;
}

export function startAppraisal(actorId: string, { employmentId, from, to }: StartAppraisalInput): Promise<BooksResult> {
  return run(actorId, "appraisal", async (tx) => {
    const m = await lockStaff(tx, employmentId);
    if (!m) return NOT_THERE;
    if (m.userId === actorId) return OWN;
    if (m.lastDay && m.lastDay < today()) return fail("left", `${m.fullName} has left.`);
    if (to < m.joinedOn.slice(0, 7)) return fail("before_joining", `${m.fullName} joined in ${formatMonth(m.joinedOn)}.`); // prettier-ignore
    const own = await tx
      .select({ state: appraisal.state, first: appraisal.fromMonth, last: appraisal.toMonth })
      .from(appraisal)
      .where(eq(appraisal.employmentId, employmentId));
    if (own.some((a) => a.state !== "finished"))
      return fail("open", `${m.fullName} has an appraisal that is not finished yet.`);
    // the same period again is how a finished appraisal is put right (it never changes); any other overlap is a slip
    const [first, last] = [`${from}-01`, `${to}-01`];
    const over = own.find((a) => a.first <= last && a.last >= first && !(a.first === first && a.last === last));
    if (over)
      return fail(
        "overlap",
        `${m.fullName} has an appraisal for ${formatMonth(over.first)} to ${formatMonth(over.last)}. Choose months outside it, or exactly the same months to put it right.`,
      );
    await tx.insert(appraisal).values({
      employmentId,
      fromMonth: first,
      toMonth: last,
      startedOn: today(),
      startedBy: actorId,
    });
    return done;
  });
}

/** Every point marked, and the two texts; it then waits for HR. Filled in again after it was sent back. */
export function fillAppraisal(actor: AuthUser, id: string, input: FillAppraisalInput): Promise<BooksResult> {
  return run(
    actor.id,
    "appraisal",
    async (tx) => {
      const found = await lockAppraisal(tx, id);
      if (!found || !fills(actor, found.a)) return GONE;
      const { a } = found;
      if (a.state !== "to_fill") return fail("filled", "This is filled in already. Reload the page.");
      const held = (a.userId && (await heldBy([a.userId], tx)).get(a.userId)) || [];
      const points = await pointsOf(a.institutionId, held, tx);
      const marks: Mark[] = points.flatMap((p) => (input.marks[p.id] ? [{ point: p.name, mark: input.marks[p.id] }] : [])); // prettier-ignore
      if (!marks.length || marks.length !== points.length || Object.keys(input.marks).length !== points.length)
        return fail("points", "Give each point a mark. If the points changed meanwhile, reload the page.");
      await tx
        .update(appraisal)
        .set({
          state: "to_finish",
          marks,
          wentWell: input.wentWell,
          improve: input.improve,
          filledOn: today(),
          filledBy: actor.id,
          movedAt: new Date(),
        })
        .where(eq(appraisal.id, id));
      return done;
    },
    REFUSALS,
  );
}

/** Back to whoever filled it in, with what to change; what they wrote stays. */
export function sendBackAppraisal(actorId: string, id: string, { note }: { note: string }): Promise<BooksResult> {
  return run(
    actorId,
    "appraisal",
    async (tx) => {
      const found = await lockAppraisal(tx, id);
      if (!found) return GONE;
      if (found.m.userId === actorId) return OWN;
      if (found.a.state !== "to_finish") return fail("state", "This is not waiting for HR. Reload the page.");
      await tx.update(appraisal).set({ state: "to_fill", note, movedAt: new Date() }).where(eq(appraisal.id, id));
      return done;
    },
    REFUSALS,
  );
}

/** Finished for good, its PDF's facts fixed; a raise, if any, is written with it or not at all. */
export function finishAppraisal(
  actorId: string,
  id: string,
  { seen, raise }: FinishAppraisalInput,
): Promise<BooksResult> {
  return run(
    actorId,
    "appraisal",
    async (tx) => {
      const found = await lockAppraisal(tx, id);
      if (!found) return GONE;
      const { m, a } = found;
      if (m.userId === actorId) return OWN;
      if (a.state !== "to_finish") return fail("state", "This is not waiting for HR. Reload the page.");
      if (seen !== finishStamp(a, await salariesOf(a.employmentId, tx))) return STALE;
      if (raise) {
        const refused = await addSalary(tx, m, raise);
        if (refused) return refused;
      }
      const snapshot: AppraisalSnapshot = {
        template: APPRAISAL_TEMPLATE,
        institution: await schoolOf(tx, a.institutionId),
        name: a.name,
        jobTitle: a.jobTitle ?? "",
        from: a.from,
        to: a.to,
        filledBy: a.filledBy ?? "",
        finishedOn: today(),
        marks: a.marks!,
        wentWell: a.wentWell!,
        improve: a.improve!,
      };
      await tx
        .update(appraisal)
        .set({ state: "finished", note: null, finishedOn: today(), finishedBy: actorId, snapshot, movedAt: new Date() })
        .where(eq(appraisal.id, id));
      return done;
    },
    REFUSALS,
  );
}

/** One not finished can be removed: the person has seen nothing of it. */
export function removeAppraisal(actorId: string, id: string): Promise<BooksResult> {
  return run(
    actorId,
    "appraisal",
    async (tx) => {
      const found = await lockAppraisal(tx, id);
      if (!found) return GONE;
      if (found.m.userId === actorId) return OWN;
      await tx.delete(appraisal).where(eq(appraisal.id, id));
      return done;
    },
    REFUSALS,
  );
}
