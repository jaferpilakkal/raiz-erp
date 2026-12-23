// Who is to be reminded on the 28th (P9, gap 16): every family with an address (the login email, or the mother's alone,
// as every family mail goes) whose children owe something up to the end of the month, at either institution. Set-based: the same few reads however many families there are.
import { and, eq, inArray } from "drizzle-orm";
import { firstContact } from "@/lib/auth/family";
import { leftBalances } from "@/lib/db/collection";
import { db } from "@/lib/db/client";
import { emailSend, enrolment, family, familyLogin, guardian, institution, student } from "@/lib/db/schema";
import { uniqueAddresses } from "@/lib/email/messages";
import { firstName } from "@/lib/families/labels";
import { isLive, isOpen } from "./children";
import { familyOwed } from "./fees";

/** One child at one institution: what is to pay up to the end of the month, over every year there. */
export type Line = {
  institutionId: string;
  institution: string;
  phone: string | null;
  name: string;
  amount: number;
};

/**
 * The families still to be mailed this month; those refused already come last, the longest untried of them first. `to` is the addresses not
 * yet reached; `pending` is all that is due, and `term` the term it is due in when the children's years agree on it.
 */
export async function remindable(day: string) {
  const month = `${day.slice(0, 7)}-01`;
  const rows = await db()
    .select({
      enrolmentId: enrolment.id,
      familyId: family.id,
      studentId: student.id,
      name: student.fullName,
      institutionId: enrolment.institutionId,
      institution: institution.name,
      phone: institution.phone,
      status: enrolment.status,
      statusDate: enrolment.statusEffectiveDate,
    })
    .from(enrolment)
    .innerJoin(student, eq(student.id, enrolment.studentId))
    .innerJoin(family, eq(family.id, student.familyId))
    .innerJoin(institution, eq(institution.id, enrolment.institutionId));
  const balances = await leftBalances(rows.filter((r) => !isOpen(r)).map((r) => r.enrolmentId));
  const years = rows.map((r) => ({
    ...r,
    live: isLive({ status: r.status, endedOn: isOpen(r) ? null : r.statusDate }, day),
    balance: balances.get(r.enrolmentId) ?? 0,
  }));
  const owed = await familyOwed(years, day);
  const owing = [...Map.groupBy(years, (y) => y.familyId)].filter(([, own]) =>
    own.some((y) => owed.get(y.enrolmentId)!.toMonth > 0),
  );
  if (!owing.length) return [];
  const ids = owing.map(([id]) => id);
  const [parents, logins, sends] = await Promise.all([
    db()
      .select({
        familyId: guardian.familyId,
        relation: guardian.relation,
        fullName: guardian.fullName,
        email: guardian.email,
      })
      .from(guardian)
      .where(inArray(guardian.familyId, ids)),
    // a family never invited has no login row
    db()
      .select({ familyId: family.id, email: family.loginEmail, userId: familyLogin.userId })
      .from(family)
      .leftJoin(familyLogin, eq(familyLogin.familyId, family.id))
      .where(inArray(family.id, ids))
      .then((r) => new Map(r.map((l) => [l.familyId, l]))),
    db()
      .select({ familyId: emailSend.familyId, to: emailSend.toAddress, status: emailSend.status, at: emailSend.sentAt })
      .from(emailSend)
      .where(and(eq(emailSend.kind, "month_reminder"), eq(emailSend.month, month))),
  ]);
  const reached = new Set(sends.filter((s) => s.status === "sent").map((s) => `${s.familyId} ${s.to}`));
  /** When each family was last refused: 0 for one never refused. */
  const refused = new Map<string, number>();
  for (const s of sends)
    if (s.status === "failed") refused.set(s.familyId!, Math.max(s.at.getTime(), refused.get(s.familyId!) ?? 0));

  return owing
    .flatMap(([familyId, own]) => {
      const guardians = parents.filter((p) => p.familyId === familyId);
      const to = uniqueAddresses([logins.get(familyId)!.email, guardians.find((p) => p.relation === "mother")?.email]).filter(
        (address) => !reached.has(`${familyId} ${address}`),
      );
      if (!to.length) return [];
      const lines: Line[] = [...Map.groupBy(own, (y) => `${y.studentId} ${y.institutionId}`).values()].flatMap(
        (child) => {
          const amount = child.reduce((sum, y) => sum + owed.get(y.enrolmentId)!.toMonth, 0);
          const [y] = child;
          return amount > 0
            ? [{ institutionId: y!.institutionId, institution: y!.institution, phone: y!.phone, name: firstName(y!.name), amount }] // prettier-ignore
            : [];
        },
      );
      const terms = new Set(own.flatMap((y) => (y.live ? owed.get(y.enrolmentId)!.term || [] : [])));
      return [
        {
          familyId,
          to,
          contact: firstContact(guardians),
          // signing in asks for the login email
          hasLogin: !!logins.get(familyId)?.email && !!logins.get(familyId)?.userId,
          lines,
          pending: own.reduce((sum, y) => sum + owed.get(y.enrolmentId)!.pending, 0),
          term: terms.size === 1 ? [...terms][0]! : null,
        },
      ];
    })
    .sort((a, b) => (refused.get(a.familyId) ?? 0) - (refused.get(b.familyId) ?? 0) || a.familyId.localeCompare(b.familyId)); // prettier-ignore
}
export type Remindable = Awaited<ReturnType<typeof remindable>>[number];
