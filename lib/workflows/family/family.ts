// The only writer of `family` and `guardian` (the login beside them is ./login.ts). Lock order everywhere: student row, email, family row, enrolments.
import { and, asc, eq, gte, inArray, isNull, ne, or, sql, type SQL } from "drizzle-orm";
import { familyFromForm, guardiansFromForm, present } from "@/lib/applications/to-student";
import { today } from "@/lib/db/applications";
import type { Tx } from "@/lib/db/client";
import { academicYear, application, enrolment, family, guardian, student } from "@/lib/db/schema";
import { dropHeldHomes } from "@/lib/workflows/reregistration";
import { closeLogin, restartLogin } from "./login";

type Parent = Omit<typeof guardian.$inferInsert, "id" | "familyId" | "relation">;
type Change = {
  loginEmail?: string;
  villaDetails?: string;
  /** A row's own keys are saved, the others stay; null removes the parent. */
  parents?: Partial<Record<"father" | "mother", Parent | null>>;
};

/** One save per new email at a time, so two approvals with it make one family. */
export async function lockFamilyEmail(tx: Tx, email: string) {
  await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`family_email:${email}`}))`);
}

export async function lockFamily(tx: Tx, id: string) {
  const [f] = await tx.select().from(family).where(eq(family.id, id)).for("no key update");
  return f!;
}

/** What a change would write to the record: the family's own keys differ (`own`), and the parents to write. */
async function differences(tx: Tx, f: typeof family.$inferSelect, { parents = {}, ...columns }: Change) {
  const stored = await tx.select().from(guardian).where(eq(guardian.familyId, f.id));
  const writes = (["father", "mother"] as const).flatMap((relation) => {
    const row = parents[relation];
    const old = stored.find((g) => g.relation === relation);
    if (row === undefined || (!row && !old)) return [];
    if (row && old && Object.entries(row).every(([k, v]) => old[k as keyof Parent] === v)) return [];
    return [{ relation, row, old }];
  });
  const own = (Object.keys(columns) as (keyof typeof columns)[]).some(
    (k) => columns[k] !== undefined && columns[k] !== f[k],
  );
  return { columns, own, writes };
}

/** Whether `saveFamily` would write anything: a save asks before it writes, and refuses with nothing done. */
export async function familyWouldChange(tx: Tx, f: typeof family.$inferSelect, change: Change) {
  const { own, writes } = await differences(tx, f, change);
  return own || writes.length > 0;
}

/**
 * Writes what differs from the family's record, under its lock, and moves its version once; true when anything did. A new
 * home is the family's newest word, so one an answer holds for next year is given up (stage 5, gap 7), unless this is
 * that home reaching the family (`held`).
 */
export async function saveFamily(tx: Tx, familyId: string, change: Change, { held = false } = {}) {
  const f = await lockFamily(tx, familyId);
  const { columns, own, writes } = await differences(tx, f, change);
  if (columns.loginEmail !== undefined && columns.loginEmail !== f.loginEmail) await restartLogin(tx, familyId);
  for (const { relation, row, old } of writes) {
    if (!row) await tx.delete(guardian).where(eq(guardian.id, old!.id));
    else if (old) await tx.update(guardian).set(row).where(eq(guardian.id, old.id));
    else await tx.insert(guardian).values({ ...row, familyId, relation });
  }
  const changed = own || writes.length > 0;
  if (!held && columns.villaDetails !== undefined && columns.villaDetails !== f.villaDetails)
    await dropHeldHomes(tx, familyId);
  if (changed)
    await tx
      .update(family)
      .set({ ...columns, version: sql`${family.version} + 1` })
      .where(eq(family.id, familyId));
  return changed;
}

/**
 * The contacts of an approved answer (stage 5, Y4): the login email if it changed that, and the numbers of each parent
 * it names who is on record, as they were sent, emptied ones too. The caller has checked that the email is no other
 * family's (`lockFamilyEmail`).
 */
export async function saveContacts(
  tx: Tx,
  familyId: string,
  { loginEmail, ...numbers }: { loginEmail?: string } & Partial<Record<"father" | "mother", Partial<Parent>>>,
) {
  const onRecord = await tx.select({ is: guardian.relation }).from(guardian).where(eq(guardian.familyId, familyId));
  return saveFamily(tx, familyId, {
    loginEmail,
    // a parent on record keeps the name: only the numbers are written
    parents: Object.fromEntries(onRecord.map((g) => [g.is, numbers[g.is] as Parent | undefined])),
  });
}

/** Gap 7: Transportation looks at the area of every year these children ride that is not over: a family's, or one child's. */
export async function markNewHome(tx: Tx, children: SQL) {
  const day = today();
  // locked first in the order everybody takes several years (year's start, then id), which an UPDATE alone does not keep
  const years = await tx
    .select({ id: enrolment.id })
    .from(enrolment)
    .innerJoin(academicYear, eq(academicYear.id, enrolment.academicYearId))
    .where(
      and(
        inArray(enrolment.studentId, tx.select({ id: student.id }).from(student).where(children)),
        eq(enrolment.transportOptIn, true),
        or(isNull(enrolment.transportUntil), gte(enrolment.transportUntil, day)),
        inArray(enrolment.status, ["approved", "enrolled"]),
        gte(academicYear.endDate, day),
      ),
    )
    .orderBy(asc(academicYear.startDate), asc(enrolment.id))
    .for("no key update", { of: enrolment });
  if (!years.length) return;
  await tx
    .update(enrolment)
    .set({ transportCheck: "address", transportCheckOn: day })
    .where(
      inArray(
        enrolment.id,
        years.map((y) => y.id),
      ),
    );
}

/** The family a child leaves empty frees its address and closes its login; nothing is deleted. */
export async function emptyFamily(tx: Tx, familyId: string) {
  await tx
    .update(family)
    .set({ loginEmail: null, version: sql`${family.version} + 1` })
    .where(and(eq(family.id, familyId), sql`${family.loginEmail} is not null`));
  await closeLogin(tx, familyId);
}

/**
 * Approval's half (gap 1): the family with the form's email, else a re-registered only child's own, else a new one. The
 * form is the family's newest word: what it says replaces, a blank never clears. `owner` is the locked student of a
 * re-registration; once the caller has moved them, `childMoved` (./requests) tidies the family they left. `changed` is
 * true when an existing family's record moved.
 */
export async function joinFamily(tx: Tx, a: typeof application.$inferSelect, owner?: { id: string; familyId: string }) {
  const fresh = familyFromForm(a);
  await lockFamilyEmail(tx, fresh.loginEmail);
  const found = await tx
    .select()
    .from(family)
    .where(or(eq(family.loginEmail, fresh.loginEmail), owner ? eq(family.id, owner.familyId) : undefined))
    .orderBy(asc(family.id))
    .for("no key update");
  const [sibling] = owner
    ? await tx
        .select({ id: student.id })
        .from(student)
        .where(and(eq(student.familyId, owner.familyId), ne(student.id, owner.id)))
        .limit(1)
    : [];
  const alone = owner && !sibling;
  const target =
    found.find((f) => f.loginEmail === fresh.loginEmail) ??
    (alone ? found.find((f) => f.id === owner.familyId) : undefined);
  const named = guardiansFromForm(a);
  const newHome = (f?: typeof family.$inferSelect) =>
    !!f && f.villaDetails !== null && f.villaDetails !== fresh.villaDetails;
  // a child who changes family takes no brother along: only their own years have a new home
  if (owner && target?.id !== owner.familyId && newHome(found.find((f) => f.id === owner.familyId)))
    await markNewHome(tx, eq(student.id, owner.id));
  if (!target) {
    const [{ id: familyId }] = await tx.insert(family).values(fresh).returning({ id: family.id });
    // a re-registered child leaving brothers and sisters keeps a parent the form does not name, as a blank clears none
    const had = owner ? await tx.select().from(guardian).where(eq(guardian.familyId, owner.familyId)) : [];
    const rows = (["father", "mother"] as const).flatMap((relation) => {
      const now = named.find((g) => g.relation === relation);
      const row = { ...had.find((g) => g.relation === relation), ...(now && present(now)) };
      return row.fullName ? [{ ...(row as Parent), id: undefined, familyId, relation }] : [];
    });
    if (rows.length) await tx.insert(guardian).values(rows);
    return { familyId, changed: false };
  }
  // its own parents and those the form names: one the child had in another family may be a stranger to these children
  const changed = await saveFamily(tx, target.id, {
    ...fresh,
    parents: Object.fromEntries(named.map(({ relation, ...g }) => [relation, present(g) as Parent])),
  });
  if (newHome(target)) await markNewHome(tx, eq(student.familyId, target.id));
  return { familyId: target.id, changed };
}
