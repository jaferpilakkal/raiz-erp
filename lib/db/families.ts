// The office's reads of families (P11; stage 4, tasks 3.1 to 3.3, 3.5). Which family an office sees is `officeHolds`'
// rule (DR-42), worked out for many families at once; a save asks `holdersOf`, which is `officeHolds` itself.
import { and, asc, desc, eq, inArray, isNull, sql, type SQL } from "drizzle-orm";
import { firstContact } from "@/lib/auth/family";
import { institutionsFor, may, type AuthUser } from "@/lib/authz";
import { mailWords, type EmailKind } from "@/lib/email/messages";
import { lastLeft } from "@/lib/years";
import { leftBalances } from "./collection";
import { keeps } from "./family/children";
import { today } from "./applications";
import { db, type Db, type Tx } from "./client";
import {
  academicYear,
  division,
  document,
  emailSend,
  enrolment,
  family,
  familyLogin,
  familyRequest,
  grade,
  guardian,
  institution,
  leaveRequest,
  student,
  transportRequest,
} from "./schema";
import { waiting } from "./reregistration";
import { officeHolds } from "./students";

/** Every year of the students the condition picks, the newest first. */
const yearsOf = (where: SQL | undefined) =>
  db()
    .select({
      familyId: student.familyId,
      studentId: student.id,
      name: student.fullName,
      enrolmentId: enrolment.id,
      institutionId: enrolment.institutionId,
      institutionName: institution.name,
      tone: institution.tone,
      startDate: academicYear.startDate,
      status: enrolment.status,
      // of an ended year only: an open one keeps the date of a return
      endedOn: sql<
        string | null
      >`case when ${enrolment.status} in ('withdrawn', 'completed') then ${enrolment.statusEffectiveDate} end`,
      grade: grade.name,
      division: division.name,
      waits: waiting,
    })
    .from(enrolment)
    .innerJoin(student, eq(student.id, enrolment.studentId))
    .innerJoin(academicYear, eq(academicYear.id, enrolment.academicYearId))
    .innerJoin(institution, eq(institution.id, enrolment.institutionId))
    .innerJoin(grade, eq(grade.id, enrolment.gradeId))
    .leftJoin(division, eq(division.id, enrolment.divisionId))
    .where(where)
    .orderBy(desc(academicYear.startDate), asc(student.fullName), asc(enrolment.id));
type Year = Awaited<ReturnType<typeof yearsOf>>[number];

const open = (y: Year) => y.status === "approved" || y.status === "enrolled";

function groupBy<T>(items: T[], key: (t: T) => string) {
  const out = new Map<string, T[]>();
  for (const t of items) {
    const list = out.get(key(t));
    if (list) list.push(t);
    else out.set(key(t), [t]);
  }
  return out;
}

/**
 * Which of these groups of years (a family's, or one child's) the user's institutions hold: by a year still open, or
 * where a child was last once none is open; only then by a balance of an ended year, read for them all at once.
 */
async function held(user: AuthUser, groups: Map<string, Year[]>) {
  const scope = institutionsFor(user, "family.manage");
  const mine = (y: Year) => scope === null || scope.includes(y.institutionId);
  const out = new Set<string>();
  const owing: [string, Year[]][] = [];
  for (const [key, years] of groups) {
    const lastOf = () => [...groupBy(years, (y) => y.studentId).values()].map(lastLeft);
    if (years.some((y) => open(y) && mine(y)) || (!years.some(open) && lastOf().some(mine))) out.add(key);
    else owing.push([key, years.filter((y) => !open(y) && mine(y))]);
  }
  const balances = await leftBalances(owing.flatMap(([, years]) => years.map((y) => y.enrolmentId)));
  for (const [key, years] of owing) if (years.some((y) => balances.get(y.enrolmentId))) out.add(key);
  return out;
}

export type FamilyChild = {
  studentId: string;
  name: string;
  /** The year the child is shown with: the one still open, else the last. */
  enrolmentId: string;
  institutionId: string;
  institutionName: string;
  tone: Year["tone"];
  status: Year["status"];
  grade: string;
  division: string | null;
};
export type OfficeFamily = {
  id: string;
  email: string | null;
  villaDetails: string | null;
  version: number;
  firstContact: string | null;
  father: typeof guardian.$inferSelect | null;
  mother: typeof guardian.$inferSelect | null;
  login: typeof familyLogin.$inferSelect | null;
  /** A child of theirs is at school, or money is owed either way: else the login closes (gap 5, `familyYears`). */
  atSchool: boolean;
  children: FamilyChild[];
};

/**
 * The families the user's institutions hold, each once, by their first contact's name; `only` narrows them. A fixed
 * number of queries however many there are.
 */
export async function familiesOf(user: AuthUser, only?: string[]): Promise<OfficeFamily[]> {
  const scope = institutionsFor(user, "family.manage");
  if (!may(user, "family.manage") || only?.length === 0) return [];
  // a family with a year at one of the user's institutions; nothing else can be theirs
  const theirs =
    scope === null
      ? undefined
      : inArray(
          student.familyId,
          db()
            .select({ id: student.familyId })
            .from(student)
            .innerJoin(enrolment, eq(enrolment.studentId, student.id))
            .where(inArray(enrolment.institutionId, [...scope])),
        );
  const years = await yearsOf(and(theirs, only && inArray(student.familyId, only)));
  const byFamily = groupBy(years, (y) => y.familyId);
  const ids = [...(await held(user, byFamily))];
  if (!ids.length) return [];
  const [rows, parents] = await Promise.all([
    db()
      .select({ f: family, login: familyLogin })
      .from(family)
      .leftJoin(familyLogin, eq(familyLogin.familyId, family.id))
      .where(inArray(family.id, ids)),
    db().select().from(guardian).where(inArray(guardian.familyId, ids)),
  ]);
  const parentsOf = groupBy(parents, (p) => p.familyId);
  // gap 5: of the families with no open year anywhere, those still owing or owed, read for them all at once
  const ended = ids.flatMap((id) => (byFamily.get(id)!.some(open) ? [] : byFamily.get(id)!));
  const balances = await leftBalances(ended.map((y) => y.enrolmentId));
  const out = rows.map(({ f, login }): OfficeFamily => {
    const own = parentsOf.get(f.id) ?? [];
    const children = [...groupBy(byFamily.get(f.id)!, (y) => y.studentId).values()].map((of): FamilyChild => {
      const y = of.find(open) ?? lastLeft(of);
      const { studentId, name, enrolmentId, institutionId, institutionName, tone, grade, division } = y;
      return { studentId, name, enrolmentId, institutionId, institutionName, tone, grade, division, status: y.status };
    });
    return {
      id: f.id,
      email: f.loginEmail,
      villaDetails: f.villaDetails,
      version: f.version,
      firstContact: firstContact(own),
      father: own.find((p) => p.relation === "father") ?? null,
      mother: own.find((p) => p.relation === "mother") ?? null,
      login,
      atSchool: byFamily.get(f.id)!.some((y) => y.waits || keeps(y, balances, today())),
      children: children.sort((a, b) => a.name.localeCompare(b.name)),
    };
  });
  return out.sort((a, b) => (a.firstContact ?? "").localeCompare(b.firstContact ?? "") || a.id.localeCompare(b.id));
}

/** A family with a login: a password has been chosen. */
export const hasLogin = (f: OfficeFamily) => !!f.login?.userId && !f.login.closedAt;

const AGAIN_AFTER = 7 * 86_400_000;
/**
 * "Invite all" takes it: a child at school or money open (gap 5), an email, no login, no invitation in the last 7 days
 * (gap 6) and none waiting already.
 */
export const invitable = (f: OfficeFamily, now = Date.now()) =>
  f.atSchool &&
  !!f.email &&
  !hasLogin(f) &&
  !f.login?.inviteQueuedAt &&
  !(f.login?.invitedAt && now - f.login.invitedAt.getTime() < AGAIN_AFTER);

export const childrenOf = async (familyId: string, q: Db | Tx = db()) =>
  (await q.select({ id: student.id }).from(student).where(eq(student.familyId, familyId))).map((s) => s.id);

/**
 * The user's institutions that hold these children (`officeHolds`), the one of the newest year first: what a save of
 * theirs is authorized against and whose documents it renews. None: the family or child is not the user's.
 */
export async function holdersOf(user: AuthUser, studentIds: string[], q: Db | Tx = db()) {
  const scope = institutionsFor(user, "family.manage");
  if (!studentIds.length || !may(user, "family.manage")) return [];
  const years = await q
    .select({ institutionId: enrolment.institutionId })
    .from(enrolment)
    .innerJoin(academicYear, eq(academicYear.id, enrolment.academicYearId))
    .where(inArray(enrolment.studentId, studentIds))
    .orderBy(desc(academicYear.startDate));
  const out: string[] = [];
  for (const id of new Set(years.map((y) => y.institutionId)))
    if ((scope === null || scope.includes(id)) && (await officeHolds(studentIds, id, q))) out.push(id);
  return out;
}

/**
 * The changes that wait and that this user may answer, the longest waiting first: a family's contacts by who holds the
 * family, a child's health by who holds the child. A login without the right costs no query.
 */
export async function waitingChanges(user: AuthUser) {
  if (!may(user, "family.manage")) return [];
  const rows = await db()
    .select()
    .from(familyRequest)
    .where(isNull(familyRequest.outcome))
    .orderBy(asc(familyRequest.askedAt), asc(familyRequest.id));
  if (!rows.length) return [];
  const years = await yearsOf(
    inArray(
      student.familyId,
      rows.map((r) => r.familyId),
    ),
  );
  const families = await held(
    user,
    groupBy(years, (y) => y.familyId),
  );
  const children = await held(
    user,
    groupBy(
      years.filter((y) => rows.some((r) => r.studentId === y.studentId)),
      (y) => y.studentId,
    ),
  );
  const mine = rows.filter((r) => (r.studentId ? children.has(r.studentId) : families.has(r.familyId)));
  if (!mine.length) return [];
  const parents = await db()
    .select()
    .from(guardian)
    .where(
      inArray(
        guardian.familyId,
        mine.map((r) => r.familyId),
      ),
    );
  return mine.map((r) => {
    const own = years.filter((y) => y.familyId === r.familyId);
    const names = new Map(own.map((y) => [y.studentId, y.name]));
    return {
      ...r,
      contact: firstContact(parents.filter((p) => p.familyId === r.familyId)),
      /** Health: the child's; contacts: every child of the family. */
      children: r.studentId
        ? [names.get(r.studentId) ?? []].flat()
        : [...names.values()].sort((a, b) => a.localeCompare(b)),
    };
  });
}
export type WaitingChange = Awaited<ReturnType<typeof waitingChanges>>[number];

/** The number on Families in the menu. */
export const pendingFamilyRequests = async (user: AuthUser) => (await waitingChanges(user)).length;

/** What the answer window starts from: today's values. */
export async function answerValues(r: WaitingChange) {
  const [f] = await db().select().from(family).where(eq(family.id, r.familyId));
  if (r.studentId) {
    const [child] = await db().select().from(student).where(eq(student.id, r.studentId));
    return { about: "health" as const, child: child! };
  }
  const parents = await db().select().from(guardian).where(eq(guardian.familyId, r.familyId));
  return {
    about: "contacts" as const,
    family: f!,
    father: parents.find((p) => p.relation === "father") ?? null,
    mother: parents.find((p) => p.relation === "mother") ?? null,
  };
}

/** A request's family and child, for the check before its answer; null for an unknown one. */
export async function changeOf(id: string) {
  const [r] = await db()
    .select({ familyId: familyRequest.familyId, studentId: familyRequest.studentId })
    .from(familyRequest)
    .where(eq(familyRequest.id, id));
  return r ?? null;
}

type Answer = { kind: EmailKind; enrolmentId: string | null; at: Date; outcome: string };

/** The answers this family was mailed about: its leave and transport requests by year, its own change requests. */
async function answersOf(familyId: string, enrolmentIds: string[]): Promise<Answer[]> {
  const [leave, transport, changes] = await Promise.all([
    db().select().from(leaveRequest).where(inArray(leaveRequest.enrolmentId, enrolmentIds)),
    db().select().from(transportRequest).where(inArray(transportRequest.enrolmentId, enrolmentIds)),
    db().select().from(familyRequest).where(eq(familyRequest.familyId, familyId)),
  ]);
  const of = (
    kind: EmailKind,
    said: string[],
    list: { enrolmentId?: string; outcome: string | null; answeredAt: Date | null }[],
  ): Answer[] =>
    list.flatMap((r) =>
      r.outcome && said.includes(r.outcome)
        ? [{ kind, enrolmentId: r.enrolmentId ?? null, at: r.answeredAt!, outcome: r.outcome }]
        : [],
    );
  return [
    ...of("leave_answered", ["approved", "rejected"], leave),
    ...of("transport_answered", ["accepted", "declined"], transport),
    ...of("family_answered", ["answered", "declined"], changes),
  ];
}

/** "Emails sent" (P11): one line for each mail, however many addresses it went to, the newest first. */
export async function familyEmails(familyId: string) {
  const rows = await db()
    .select({
      at: emailSend.sentAt,
      kind: emailSend.kind,
      enrolmentId: emailSend.enrolmentId,
      to: emailSend.toAddress,
      status: emailSend.status,
      student: student.fullName,
      snapshot: document.snapshot,
    })
    .from(emailSend)
    .leftJoin(enrolment, eq(enrolment.id, emailSend.enrolmentId))
    .leftJoin(student, eq(student.id, enrolment.studentId))
    .leftJoin(document, eq(document.id, emailSend.documentId))
    .where(eq(emailSend.familyId, familyId))
    .orderBy(desc(emailSend.sentAt), asc(emailSend.toAddress));
  const answers = await answersOf(
    familyId,
    rows.flatMap((r) => r.enrolmentId ?? []),
  );
  // one attempt's rows share one `sent_at`
  const mails = [...groupBy(rows, (r) => `${r.at.getTime()} ${r.kind} ${r.enrolmentId}`).entries()];
  return mails.map(([key, of], i) => {
    const [r] = of;
    // a mail's row names no request: it was about one answered since the mail of its kind before it (newest first)
    const before = mails.slice(i + 1).find(([, [x]]) => x!.kind === r!.kind && x!.enrolmentId === r!.enrolmentId);
    const since = before?.[1][0]!.at;
    const said = new Set(
      answers
        .filter((a) => a.kind === r!.kind && a.enrolmentId === r!.enrolmentId)
        .filter((a) => a.at <= r!.at && (!since || a.at > since))
        .map((a) => a.outcome),
    );
    const printed = r!.snapshot as { invoiceNo?: string; creditNoteNo?: string } | null;
    return {
      key,
      at: r!.at,
      what: mailWords(r!.kind as EmailKind, {
        student: r!.student,
        receiptNo: printed?.invoiceNo,
        creditNoteNo: printed?.creditNoteNo,
        // two different answers it could have been: it stays "answered"
        outcome: said.size === 1 ? [...said][0] : undefined,
      }),
      sent: of.some((x) => x.status === "sent"),
      failed: of.filter((x) => x.status === "failed").map((x) => x.to),
    };
  });
}
