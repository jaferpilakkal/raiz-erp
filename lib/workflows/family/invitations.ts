// "Invite all" (P11; stage 4, decision 6): a mark on each family's login, and a run that sends some of them at a time,
// oldest first, so the school's mailbox is not refused for sending hundreds at once.
import { and, asc, eq, isNotNull, isNull, or, sql } from "drizzle-orm";
import type { AuthUser } from "@/lib/authz";
import { familiesOf, invitable } from "@/lib/db/families";
import { family, familyLogin } from "@/lib/db/schema";
import { withActor } from "@/lib/db/with-actor";
import { emailOn } from "@/lib/email/mailer";
import { sendEmail } from "@/lib/workflows/email";
import { makeLink, undoInvitation } from "./login";

const REASON = "family_invitations";

/** Marks every family of the user's that has an email, no login and no invitation in the last 7 days. */
export async function queueInvitations(actor: AuthUser) {
  const ids = (await familiesOf(actor)).filter((f) => invitable(f)).map((f) => f.id);
  if (!ids.length) return 0;
  await withActor(actor.id, REASON, (tx) =>
    tx
      .insert(familyLogin)
      .values(ids.map((familyId) => ({ familyId, inviteQueuedAt: sql`now()` })))
      .onConflictDoUpdate({
        target: familyLogin.familyId,
        set: { inviteQueuedAt: sql`now()` },
        // asked again here: a login chosen since the list was read is not marked
        setWhere: isNull(familyLogin.userId),
      }),
  );
  return ids.length;
}

const unmark = (familyId: string) =>
  withActor(null, REASON, (tx) =>
    tx.update(familyLogin).set({ inviteQueuedAt: null }).where(eq(familyLogin.familyId, familyId)),
  );

/**
 * The oldest mark, claimed before its mail is sent: the invitation is stamped, so a run beside this one passes it. A
 * run that died between claim and send finds it again after an hour.
 */
const claim = () =>
  withActor(null, REASON, async (tx) => {
    const [next] = await tx
      .select({ familyId: familyLogin.familyId })
      .from(familyLogin)
      .where(
        and(
          isNotNull(familyLogin.inviteQueuedAt),
          or(
            isNull(familyLogin.invitedAt),
            sql`${familyLogin.invitedAt} < ${familyLogin.inviteQueuedAt}`,
            sql`${familyLogin.invitedAt} < now() - interval '1 hour'`,
          ),
        ),
      )
      .orderBy(asc(familyLogin.inviteQueuedAt), asc(familyLogin.familyId))
      .limit(1)
      .for("update", { skipLocked: true });
    if (!next) return null;
    const token = await makeLink(tx, next.familyId, "invite");
    await tx
      .update(familyLogin)
      .set({ invitedAt: sql`now()` })
      .where(eq(familyLogin.familyId, next.familyId));
    return { familyId: next.familyId, token };
  });

/** A refused address keeps its mark at the back of the queue, so it never holds up those behind it. */
const requeue = (familyId: string) =>
  withActor(null, REASON, (tx) =>
    tx
      .update(familyLogin)
      .set({ inviteQueuedAt: sql`now()` })
      .where(eq(familyLogin.familyId, familyId)),
  );

/**
 * Sends the queued invitations while the run has mails left. The first one the mailbox refuses ends them for this run,
 * not the mails after them: one address refused for good would keep those from ever going. Safe to run twice at once.
 */
export async function sendQueued(run = { left: 40 }) {
  let sent = 0;
  if (!emailOn()) return sent;
  // nothing left to send: a password chosen since, a family emptied, an email gone
  await withActor(null, REASON, (tx) =>
    tx
      .update(familyLogin)
      .set({ inviteQueuedAt: null })
      .where(
        and(
          isNotNull(familyLogin.inviteQueuedAt),
          or(
            isNotNull(familyLogin.userId),
            isNotNull(familyLogin.closedAt),
            sql`exists (select 1 from ${family} where ${family.id} = ${familyLogin.familyId} and ${family.loginEmail} is null)`,
          ),
        ),
      ),
  );
  while (run.left > 0) {
    const next = await claim();
    if (!next) break;
    const r = await sendEmail({ kind: "family_invite", ...next }, null);
    if (r.state === "failed") {
      await requeue(next.familyId); // the claim is taken back by the send
      break;
    }
    if (r.state !== "sent") await undoInvitation(next.familyId, next.token);
    else {
      sent++;
      run.left--;
    }
    await unmark(next.familyId);
  }
  return sent;
}
