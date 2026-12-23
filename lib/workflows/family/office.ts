// What the office does with a family's record (P11; stage 4, task 3.2). Lock order, as ./family.ts: the student's row,
// the email, the family's row, the enrolments.
import { and, eq, isNull, ne, sql } from "drizzle-orm";
import type { AuthUser } from "@/lib/authz";
import { loginEmail } from "@/lib/applications/to-student";
import { childrenOf, holdersOf } from "@/lib/db/families";
import { family, familyLogin, familyRequest, student } from "@/lib/db/schema";
import { withActor } from "@/lib/db/with-actor";
import { inScope, refreshDocumentsIn } from "@/lib/documents/refresh";
import { emailOn } from "@/lib/email/mailer";
import { emptyFamily, lockFamily, lockFamilyEmail, markNewHome, saveFamily } from "./family";
import { claimInvitation, endSessions, renewInvitation } from "./login";
import { closeContacts } from "./requests";

export type Invite = { kind: "family_invite"; familyId: string; token: string };
type Refused = { ok: false; error: { code: string; message: string; fields?: Record<string, string> } };
export type OfficeResult = { ok: true; invite: Invite | null } | Refused;

const fail = (code: string, message: string, fields?: Record<string, string>): Refused => ({
  ok: false,
  error: { code, message, ...(fields && { fields }) },
});
export const NO_FAMILY = fail("not_found", "This family is not available to you.");
const STALE = fail("stale", "Someone else saved this family since you opened it. Reload the page to see it.");
const TAKEN = "Another family already has this email.";

/**
 * The login email, saved behind the switch. Whoever had the old one is out at once (session and password), and the new
 * address is invited, once the save is in.
 */
export async function saveLoginEmail(
  actor: AuthUser,
  { familyId, version, email }: { familyId: string; version: number; email: string },
): Promise<OfficeResult> {
  const address = loginEmail(email);
  const saved = await withActor(actor.id, "unlock", async (tx) => {
    await lockFamilyEmail(tx, address);
    const f = await lockFamily(tx, familyId);
    const holders = f ? await holdersOf(actor, await childrenOf(familyId, tx), tx) : [];
    if (!holders.length) return NO_FAMILY;
    if (version !== f.version) return STALE;
    if (address === f.loginEmail) return { ok: true as const, moved: false, userId: null };
    const [taken] = await tx
      .select({ id: family.id })
      .from(family)
      .where(and(eq(family.loginEmail, address), ne(family.id, familyId)));
    if (taken) return fail("invalid", TAKEN, { email: TAKEN });
    const [had] = await tx.select().from(familyLogin).where(eq(familyLogin.familyId, familyId));
    await saveFamily(tx, familyId, { loginEmail: address }); // begins the login again
    // the letter prints the email: a new version where this office acts, the other's follow when it next saves (Q17)
    for (const id of holders) await refreshDocumentsIn(tx, inScope.family(familyId, id), "change");
    return { ok: true as const, moved: true, userId: had?.userId ?? null };
  });
  if (!saved.ok) return saved;
  if (saved.userId) await endSessions(saved.userId);
  const token = saved.moved && emailOn() ? await claimInvitation(familyId, address) : null;
  return { ok: true, invite: token ? { kind: "family_invite", familyId, token } : null };
}

/** "Send a new invitation" (gap 6): the one before stops working. */
export async function sendInvitation(actor: AuthUser, familyId: string): Promise<OfficeResult> {
  if (!emailOn()) return fail("email_off", "Email is not set up yet, so no invitation can be sent.");
  return withActor(actor.id, "family", async (tx) => {
    const f = await lockFamily(tx, familyId);
    if (!f || !(await holdersOf(actor, await childrenOf(familyId, tx), tx)).length) return NO_FAMILY;
    if (!f.loginEmail) return fail("no_email", "This family has no email yet. Add it behind the lock first.");
    const token = await renewInvitation(tx, familyId);
    if (!token) return fail("too_soon", "An invitation went out less than a minute ago.");
    return { ok: true as const, invite: { kind: "family_invite" as const, familyId, token } };
  });
}

/**
 * "Add a child" (gap 4): a brother or sister whose form gave another email moves into this family, with its record. The
 * family left without a child loses its login, as at an approval.
 */
export async function addChild(
  actor: AuthUser,
  { familyId, admissionNo }: { familyId: string; admissionNo: string },
): Promise<OfficeResult> {
  return withActor(actor.id, "family", async (tx) => {
    const [child] = await tx
      .select({ id: student.id, familyId: student.familyId })
      .from(student)
      .where(eq(student.admissionNo, admissionNo))
      .for("no key update");
    if (!child) return fail("not_found", "Choose a student from the list.");
    if (child.familyId === familyId) return fail("already", "That child is in this family already.");
    // the two families in one order, so two moves cannot hold each other up
    const locked = new Map<string, typeof family.$inferSelect>();
    for (const id of [familyId, child.familyId].sort()) locked.set(id, await lockFamily(tx, id));
    const to = locked.get(familyId);
    const from = locked.get(child.familyId)!;
    if (!to || !(await holdersOf(actor, await childrenOf(to.id, tx), tx)).length) return NO_FAMILY;
    // both the child and the family they leave: a brother there does not make the child this office's
    const acting = await holdersOf(actor, [child.id], tx); // before the move: whose documents of the child are renewed
    if (!acting.length || !(await holdersOf(actor, await childrenOf(from.id, tx), tx)).length)
      return fail("not_allowed", "That child is another institution’s. Its office can add the child.");

    await tx
      .update(student)
      .set({ familyId, version: sql`${student.version} + 1` })
      .where(eq(student.id, child.id));
    // a page opened before the move must not save over it
    await tx
      .update(family)
      .set({ version: sql`${family.version} + 1` })
      .where(eq(family.id, familyId));
    // only this child's own years have a new home, as at an approval
    if (from.villaDetails !== null && from.villaDetails !== to.villaDetails)
      await markNewHome(tx, eq(student.id, child.id));
    // the child's own waiting request goes with them
    await tx
      .update(familyRequest)
      .set({ familyId })
      .where(and(eq(familyRequest.studentId, child.id), isNull(familyRequest.outcome)));
    if (!(await childrenOf(from.id, tx)).length) {
      await emptyFamily(tx, from.id);
      await closeContacts(tx, actor.id, from.id);
    }
    for (const institutionId of acting)
      await refreshDocumentsIn(tx, inScope.student(child.id, institutionId), "change");
    return { ok: true as const, invite: null };
  });
}
