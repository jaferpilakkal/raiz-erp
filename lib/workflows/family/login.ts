// The only writer of `family_login` and `family_link` (guard test). A family signs in to Supabase under an address of
// ours (ADR-059); its links are ours too: a random token kept as its hash, used once, 7 days or an hour (gap 6).
// Lock order: the family row (when held), then the login, then its links.
import { createHash, randomBytes } from "node:crypto";
import * as Sentry from "@sentry/nextjs";
import { and, eq, gt, isNotNull, isNull, or, sql } from "drizzle-orm";
import { signInAddress } from "@/lib/auth/family";
import { supabaseAdmin } from "@/lib/auth/supabase";
import { db, type Tx } from "@/lib/db/client";
import { familyYears } from "@/lib/db/family/children";
import { family, familyLink, familyLogin } from "@/lib/db/schema";
import { withActor } from "@/lib/db/with-actor";

type Kind = (typeof familyLink.$inferSelect)["kind"];
const LIFE: Record<Kind, number> = { invite: 7 * 24 * 3600, password: 3600 };
const REASON = "family_login";
const hashOf = (token: string) => createHash("sha256").update(token).digest("hex");
const live = and(isNull(familyLink.usedAt), gt(familyLink.until, sql`now()`));

/** Every link of the family that still works stops working. */
export async function endLinks(tx: Tx, familyId: string) {
  await tx
    .update(familyLink)
    .set({ until: sql`now()` })
    .where(and(eq(familyLink.familyId, familyId), live));
}

const lockLogin = (tx: Tx, familyId: string) =>
  tx.select().from(familyLogin).where(eq(familyLogin.familyId, familyId)).for("update");

/** A new link; the ones before it stop working. Only the hash is stored: the token goes into the mail and nowhere else. */
export async function makeLink(tx: Tx, familyId: string, kind: Kind) {
  await lockLogin(tx, familyId); // two at once leave one working link
  await endLinks(tx, familyId);
  const token = randomBytes(32).toString("base64url");
  await tx
    .insert(familyLink)
    .values({ familyId, kind, tokenHash: hashOf(token), until: sql`now() + make_interval(secs => ${LIFE[kind]})` });
  return token;
}

/**
 * The login email is another: whoever had the old one is out. Without `userId` their session and their password open
 * nothing (the next password chosen ends both at Supabase), and the next admission mail invites the new address.
 */
export async function restartLogin(tx: Tx, familyId: string) {
  await tx
    .update(familyLogin)
    .set({ userId: null, invitedAt: null, passwordSetAt: null, lastSignedInAt: null, inviteQueuedAt: null })
    .where(eq(familyLogin.familyId, familyId));
  await endLinks(tx, familyId);
}

/** A family left with no child has no login (gap 5). */
export async function closeLogin(tx: Tx, familyId: string) {
  await tx
    .update(familyLogin)
    .set({ closedAt: sql`now()` })
    .where(and(eq(familyLogin.familyId, familyId), isNull(familyLogin.closedAt)));
  await endLinks(tx, familyId);
}

const linkOf = (tx: Tx | ReturnType<typeof db>, token: string) =>
  tx
    .select({ id: familyLink.id, familyId: familyLink.familyId, userId: familyLogin.userId, email: family.loginEmail })
    .from(familyLink)
    .innerJoin(familyLogin, eq(familyLogin.familyId, familyLink.familyId))
    .innerJoin(family, eq(family.id, familyLink.familyId))
    .where(and(eq(familyLink.tokenHash, hashOf(token)), live, isNull(familyLogin.closedAt)));

/** Read only, so a mail scanner that opens the link uses nothing up. Null: unknown, used, old or closed. */
export async function openLink(token: string) {
  const [l] = await linkOf(db(), token);
  return l?.email ? { email: l.email } : null;
}

export type Chosen = { ok: true; familyId: string } | { ok: false; code: string };

/**
 * Sets the family's password through a link, making its Supabase user on first use. Supabase ends every session of a
 * user whose password the admin API sets (tests/e2e/family.spec.ts). A refusal leaves the link usable.
 */
export async function choosePassword(token: string, password: string): Promise<Chosen> {
  const [seen] = await linkOf(db(), token);
  if (!seen) return { ok: false, code: "expired" };
  return withActor(seen.userId, REASON, async (tx) => {
    await lockLogin(tx, seen.familyId);
    // of two posts of one link, the second waits here and then finds it used
    const [link] = await linkOf(tx, token).for("update", { of: familyLink });
    if (!link?.email) return { ok: false as const, code: "expired" };
    const address = signInAddress(link.familyId);
    // by address, not by our row: a user made before a transaction that then failed is taken up again
    const [had] = await tx.execute<{ id: string }>(sql`select id from auth.users where email = ${address}`);
    const admin = supabaseAdmin(10_000).auth.admin; // the locks and the connection held here never wait on it for ever
    const { data, error } = had
      ? await admin.updateUserById(had.id, { password })
      : await admin.createUser({ email: address, password, email_confirm: true });
    if (error) return { ok: false as const, code: error.code ?? "failed" };
    await tx
      .update(familyLink)
      .set({ usedAt: sql`now()` })
      .where(eq(familyLink.id, link.id));
    await tx
      .update(familyLogin)
      .set({ userId: data.user.id, passwordSetAt: sql`now()` })
      .where(eq(familyLogin.familyId, link.familyId));
    await endLinks(tx, link.familyId);
    return { ok: true as const, familyId: link.familyId };
  });
}

/** The family that may sign in with this (small, trimmed) email, or null. */
export async function familyOfEmail(email: string) {
  const [f] = await db()
    .select({ familyId: familyLogin.familyId, userId: familyLogin.userId, invitedAt: familyLogin.invitedAt })
    .from(family)
    .innerJoin(familyLogin, eq(familyLogin.familyId, family.id))
    .where(
      and(
        eq(family.loginEmail, email),
        isNull(familyLogin.closedAt),
        or(isNotNull(familyLogin.invitedAt), isNotNull(familyLogin.userId)),
      ),
    );
  return f ?? null;
}

export async function recordSignIn(userId: string) {
  await withActor(userId, REASON, (tx) =>
    tx
      .update(familyLogin)
      .set({ lastSignedInAt: sql`now()` })
      .where(eq(familyLogin.userId, userId)),
  );
}

/** Forgot password: the mail to send, or null when no family with that email has a login, or its last child has gone. */
export async function askNewPassword(email: string) {
  const f = await familyOfEmail(email);
  if (!f || !(await familyYears(f.familyId)).length) return null;
  const token = await withActor(f.userId, REASON, (tx) => makeLink(tx, f.familyId, "password"));
  return { kind: "family_password" as const, familyId: f.familyId, token };
}

/**
 * The invitation that goes with a mail to `email`, claimed before it is sent, so two approvals at once invite once: the
 * link's token, or null when the family has been invited already, or when its login email is another by now. The family's
 * row is held: a change of the email waits, and then ends the link.
 */
export async function claimInvitation(familyId: string, email: string) {
  return withActor(null, REASON, async (tx) => {
    const [same] = await tx
      .select({ id: family.id })
      .from(family)
      .where(and(eq(family.id, familyId), eq(family.loginEmail, email)))
      .for("share");
    if (!same) return null;
    const [claimed] = await tx
      .insert(familyLogin)
      .values({ familyId, invitedAt: sql`now()` })
      .onConflictDoUpdate({
        target: familyLogin.familyId,
        set: { invitedAt: sql`now()`, closedAt: null, inviteQueuedAt: null },
        setWhere: or(isNull(familyLogin.invitedAt), isNotNull(familyLogin.closedAt)),
      })
      .returning({ familyId: familyLogin.familyId });
    return claimed ? makeLink(tx, familyId, "invite") : null;
  });
}

/**
 * "Send a new invitation" (P11): a new link even for a family invited before, which ends the one before. Null within a
 * minute of the last one. The caller holds the family's row, so two presses cannot both pass.
 */
export async function renewInvitation(tx: Tx, familyId: string) {
  const [recent] = await tx
    .select({ familyId: familyLogin.familyId })
    .from(familyLogin)
    .where(and(eq(familyLogin.familyId, familyId), gt(familyLogin.invitedAt, sql`now() - interval '1 minute'`)));
  if (recent) return null;
  await tx
    .insert(familyLogin)
    .values({ familyId, invitedAt: sql`now()` })
    .onConflictDoUpdate({
      target: familyLogin.familyId,
      set: { invitedAt: sql`now()`, closedAt: null, inviteQueuedAt: null },
    });
  return makeLink(tx, familyId, "invite");
}

/**
 * Ends every session of a sign-in the family no longer uses. Supabase signs a user out by their own token only, but
 * ends every session when the admin API sets the password: one nobody knows (tests/e2e/families.spec.ts). Raiz's own
 * check has closed the pages already, so a failure here is only reported.
 */
export async function endSessions(userId: string) {
  const { error } = await supabaseAdmin(10_000).auth.admin.updateUserById(userId, {
    password: randomBytes(32).toString("base64url"),
  });
  if (error) Sentry.captureException(error);
}

/** The invitation did not reach the login email: the claim and its link are taken back, so "Send again" invites. */
export async function undoInvitation(familyId: string, token: string) {
  await withActor(null, REASON, async (tx) => {
    await tx
      .update(familyLogin)
      .set({ invitedAt: null })
      .where(and(eq(familyLogin.familyId, familyId), isNull(familyLogin.passwordSetAt)));
    await tx
      .update(familyLink)
      .set({ until: sql`now()` })
      .where(and(eq(familyLink.tokenHash, hashOf(token)), live));
  });
}
