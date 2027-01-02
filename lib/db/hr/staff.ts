// The staff list and a staff profile (H2, H3). A record is a person with one employment of theirs, and goes by the
// employment's id (ADR-051). One without a joining date is only a name (ADR-046) and is not listed.
import {
  and,
  asc,
  desc,
  eq,
  exists,
  getTableColumns,
  gte,
  ilike,
  inArray,
  isNotNull,
  isNull,
  lt,
  ne,
  not,
  or,
  sql,
  type SQL,
} from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { authorize, ROLE_LABEL, type AuthUser, type Role } from "@/lib/authz";
import { escapeLike, today } from "@/lib/db/applications";
import { db, type Db, type Tx } from "@/lib/db/client";
import {
  hrListItem,
  institution,
  staffAccess,
  staffEmployment,
  staffFile,
  staffMember,
  staffSalary,
  staffSalaryAllowance,
  userProfile,
} from "@/lib/db/schema";
import { formatDate } from "@/lib/format";
import { FILES_OF, type FilesOf } from "@/lib/hr/labels";
import type { StaffFilters, StaffSection } from "@/lib/validators/hr";

/** Whose an employment is: how every read joins the two. */
export const itsPerson = eq(staffMember.id, staffEmployment.staffId);

/** A person with one employment: `id` is the employment's, `staffId` the person's. */
export const RECORD = { ...getTableColumns(staffMember), ...getTableColumns(staffEmployment) };
export type StaffRecord = Omit<typeof staffMember.$inferSelect, "id"> & typeof staffEmployment.$inferSelect;

/** Employed on a day: their last working day is not over yet. */
export const employedOn = (day: string) => or(isNull(staffEmployment.lastDay), gte(staffEmployment.lastDay, day));

/** Before Raiz kept salaries: only its dates are entered, and nothing of it waits for anybody. */
export const beforeRaiz = and(isNotNull(staffEmployment.lastDay), isNull(staffEmployment.jobTitleId))!;

/** A person who has not left: nobody has employed them yet, or one of their employments is not over on that day. */
export const notLeft = (day: string) =>
  sql`(select bool_or(${employedOn(day)}) from ${staffEmployment} where ${itsPerson} and ${staffEmployment.joinedOn} is not null) is not false`;

/** The Teacher role of a person's login at an institution: whoever has it is on that institution's teachers list. At any, without one. */
export const teachesAt = (institutionId?: string) =>
  db()
    .select({ one: sql`1` })
    .from(staffAccess)
    .where(
      and(
        eq(staffAccess.userId, staffMember.userId),
        institutionId ? eq(staffAccess.institutionId, institutionId) : undefined,
        eq(staffAccess.role, "teacher"),
      ),
    );

/** Who can be given a division (decision 15): whoever has the Teacher role there and has not left. */
export const classTeacherOf = (institutionId: string) => and(exists(teachesAt(institutionId)), notLeft(today()))!;

/**
 * No FK ties a class teacher to the division's centre, so this does: the Teacher role there, not left (decision 15).
 * The role's row is locked to share, so a save of roles or a leaving that takes it away waits for this naming and then
 * frees the class it made (`endClassesOf` reads afresh), or went first and this finds no role. The person's row comes
 * first (the key share the class's FK takes anyway), as HR's `lockStaff` takes it before a leaving ends the role: one
 * lock order, so naming and a leaving queue and never deadlock.
 */
export async function teacherOfCentre(tx: Tx, institutionId: string, teacherId: string) {
  await tx.select({ id: staffMember.id }).from(staffMember).where(eq(staffMember.id, teacherId)).for("key share");
  const [m] = await tx
    .select({ name: staffMember.fullName })
    .from(staffMember)
    .innerJoin(
      staffAccess,
      and(
        eq(staffAccess.userId, staffMember.userId),
        eq(staffAccess.institutionId, institutionId),
        eq(staffAccess.role, "teacher"),
      ),
    )
    .where(and(eq(staffMember.id, teacherId), notLeft(today())))
    .for("share", { of: staffAccess });
  return m?.name ?? null;
}

/** An institution's short lists (H13), in their order. */
export const hrLists = (institutionId: string, q: Db | Tx = db()) =>
  q
    .select()
    .from(hrListItem)
    .where(eq(hrListItem.institutionId, institutionId))
    .orderBy(asc(hrListItem.sort), asc(sql`lower(${hrListItem.name})`));
export type HrListItem = Awaited<ReturnType<typeof hrLists>>[number];

const title = alias(hrListItem, "title");
const department = alias(hrListItem, "department");

/** The roles of each login, as the lists show them: "Teacher", "Accountant". */
export async function rolesByUser(userIds: string[]) {
  const roles = new Map<string, string>();
  if (!userIds.length) return roles;
  const held = await db()
    .select({ id: userProfile.userId, own: userProfile.role, role: staffAccess.role })
    .from(userProfile)
    .leftJoin(staffAccess, eq(staffAccess.userId, userProfile.userId))
    .where(inArray(userProfile.userId, userIds));
  for (const id of userIds) {
    const mine = held.filter((h) => h.id === id);
    const set = new Set<Role>(mine.flatMap((h) => (h.role ? [h.role] : [])));
    if (mine.some((h) => h.own === "super_admin")) set.add("super_admin");
    roles.set(id, [...set].map((r) => ROLE_LABEL[r]).join(", "));
  }
  return roles;
}

/**
 * What a record shows of its person's documents: their own, and a visa or a work permit only where it was issued for
 * this employment (DR-82).
 */
export const itsFiles = and(
  eq(staffFile.staffId, staffEmployment.staffId),
  or(isNull(staffFile.employmentId), eq(staffFile.employmentId, staffEmployment.id)),
);

export async function staffList(institutionId: string, f: StaffFilters, today: string) {
  const rows = await db()
    .select({
      id: staffEmployment.id,
      name: staffMember.fullName,
      userId: staffMember.userId,
      joinedOn: sql<string>`${staffEmployment.joinedOn}`,
      lastDay: staffEmployment.lastDay,
      leavingReason: staffEmployment.leavingReason,
      contractEnds: staffEmployment.contractEnds,
      ministryNo: staffEmployment.ministryNo,
      jobTitle: title.name,
      department: department.name,
    })
    .from(staffEmployment)
    .innerJoin(staffMember, itsPerson)
    .leftJoin(title, eq(title.id, staffEmployment.jobTitleId)) // none yet after a move
    .leftJoin(department, eq(department.id, staffEmployment.departmentId))
    .where(
      and(
        eq(staffEmployment.institutionId, institutionId),
        not(beforeRaiz),
        isNotNull(staffEmployment.joinedOn),
        f.status === "active" ? employedOn(today) : lt(staffEmployment.lastDay, today),
        f.department ? eq(staffEmployment.departmentId, f.department) : undefined,
        f.jobTitle ? eq(staffEmployment.jobTitleId, f.jobTitle) : undefined,
      ),
    )
    .orderBy(asc(sql`lower(${staffMember.fullName})`), asc(staffEmployment.id));
  const ids = rows.map((r) => r.id);
  const users = rows.flatMap((r) => r.userId ?? []);
  const [files, held] = await Promise.all([
    ids.length
      ? db()
          .select({ employmentId: staffEmployment.id, kind: staffFile.kind, expiresOn: staffFile.expiresOn })
          .from(staffEmployment)
          .innerJoin(staffFile, itsFiles)
          .where(inArray(staffEmployment.id, ids))
      : [],
    users.length
      ? db()
          .select({
            userId: userProfile.userId,
            own: userProfile.role,
            role: staffAccess.role,
            at: staffAccess.institutionId,
            place: institution.name,
          }) // prettier-ignore
          .from(userProfile)
          .leftJoin(staffAccess, eq(staffAccess.userId, userProfile.userId))
          .leftJoin(institution, eq(institution.id, staffAccess.institutionId))
          .where(inArray(userProfile.userId, users))
          .orderBy(asc(staffAccess.role))
      : [],
  ]);
  /** Their role here; one they have only at the other institution is named with it (H2). */
  const loginRole = (userId: string | null) => {
    if (!userId) return "No login";
    const own = held.filter((h) => h.userId === userId);
    if (own.some((h) => h.own === "super_admin")) return ROLE_LABEL.super_admin;
    const here = own.filter((h) => h.role && h.at === institutionId);
    const shown = here.length
      ? here.map((h) => ROLE_LABEL[h.role!])
      : own.flatMap((h) => (h.role ? [`${ROLE_LABEL[h.role]} at ${h.place}`] : []));
    return shown.join(", ") || "My page only";
  };
  return rows.map((r) => ({
    ...r,
    loginRole: loginRole(r.userId),
    files: files.filter((x) => x.employmentId === r.id),
  }));
}
export type StaffRow = Awaited<ReturnType<typeof staffList>>[number];

/** An employment's salaries, the newest first, each with what its allowances come to by kind. */
export async function salariesOf(employmentId: string, q: Db | Tx = db()) {
  const rows = await q
    .select({
      id: staffSalary.id,
      month: sql<string>`to_char(${staffSalary.fromMonth}, 'YYYY-MM')`,
      basic: staffSalary.basic,
      allowanceId: staffSalaryAllowance.allowanceId,
      amount: staffSalaryAllowance.amount,
    })
    .from(staffSalary)
    .leftJoin(staffSalaryAllowance, eq(staffSalaryAllowance.salaryId, staffSalary.id))
    .where(eq(staffSalary.employmentId, employmentId))
    .orderBy(desc(staffSalary.fromMonth), asc(staffSalaryAllowance.allowanceId));
  const salaries = new Map<string, { id: string; month: string; basic: number; allowances: Record<string, number>; total: number }>(); // prettier-ignore
  for (const { id, month, basic, allowanceId, amount } of rows) {
    const s = salaries.get(id) ?? { id, month, basic, allowances: {}, total: basic };
    if (allowanceId) {
      s.allowances[allowanceId] = amount!;
      s.total += amount!;
    }
    salaries.set(id, s);
  }
  return [...salaries.values()];
}
export type Salary = Awaited<ReturnType<typeof salariesOf>>[number];

export const filesOf = (employmentId: string, q: Db | Tx = db()) =>
  q
    .select({
      id: staffFile.id,
      kind: staffFile.kind,
      number: staffFile.number,
      expiresOn: staffFile.expiresOn,
      path: staffFile.path,
    })
    .from(staffEmployment)
    .innerJoin(staffFile, itsFiles)
    .where(eq(staffEmployment.id, employmentId))
    .orderBy(asc(staffFile.kind));
export type StaffFileRow = Awaited<ReturnType<typeof filesOf>>[number];
/** The person's own documents, or the ones of this employment: each has its own switch (H3). */
export const filesIn = (files: StaffFileRow[], part: FilesOf) =>
  files.filter((f) => (FILES_OF[part] as readonly string[]).includes(f.kind));

/** Every employment of a person, the latest first (H3, Earlier employments). */
export const employmentsOf = (staffId: string, q: Db | Tx = db()) =>
  q
    .select({
      id: staffEmployment.id,
      institutionId: staffEmployment.institutionId,
      institutionName: institution.name,
      institutionTone: institution.tone,
      joinedOn: sql<string>`${staffEmployment.joinedOn}`,
      lastDay: staffEmployment.lastDay,
      reason: staffEmployment.leavingReason,
      isActive: staffEmployment.isActive,
      beforeRaiz: sql<boolean>`(${beforeRaiz})`,
    })
    .from(staffEmployment)
    .innerJoin(institution, eq(institution.id, staffEmployment.institutionId))
    .where(and(eq(staffEmployment.staffId, staffId), isNotNull(staffEmployment.joinedOn)))
    .orderBy(desc(staffEmployment.joinedOn));
export type Employment = Awaited<ReturnType<typeof employmentsOf>>[number];

/** The most people pointed out at once (H4). */
const SHOWN = 10;
export type Typed = { name?: string | null; emiratesId?: string | null; email?: string | null; phone?: string | null };
const oneSpaced = (v: SQL | string) => sql`regexp_replace(lower(trim(${v})), '\\s+', ' ', 'g')`;

/** Somebody either institution employs or employed, with the same name, Emirates ID, email or phone (H4). */
export async function matching(q: Db | Tx, here: string, typed: Typed, except?: string) {
  const checks = [
    ["name", typed.name ? sql`${oneSpaced(sql`${staffMember.fullName}`)} = ${oneSpaced(typed.name)}` : undefined],
    ["Emirates ID", typed.emiratesId ? eq(staffFile.number, typed.emiratesId) : undefined],
    ["email", typed.email ? eq(sql`lower(${staffMember.email})`, typed.email.toLowerCase()) : undefined],
    ["phone", typed.phone ? eq(staffMember.mobile, typed.phone) : undefined],
  ] as const;
  const given = checks.flatMap(([what, test]) => (test ? [{ what, test }] : []));
  if (!given.length) return [];
  const latest = q
    .selectDistinctOn([staffEmployment.staffId], getTableColumns(staffEmployment))
    .from(staffEmployment)
    .where(isNotNull(staffEmployment.joinedOn))
    // somebody on the way to the other institution has two: each HR sees its own, until it is over
    .orderBy(
      staffEmployment.staffId,
      desc(sql`${staffEmployment.institutionId} = ${here} and ${employedOn(today())}`),
      desc(staffEmployment.joinedOn),
    )
    .as("latest");
  const rows = await q
    .select({
      id: staffMember.id,
      name: staffMember.fullName,
      employmentId: latest.id,
      institutionId: latest.institutionId,
      institutionName: institution.name,
      joinedOn: sql<string>`${latest.joinedOn}`,
      lastDay: latest.lastDay,
      hits: sql<boolean[]>`array[${sql.join(
        given.map((g) => sql`coalesce(${g.test}, false)`),
        sql`, `,
      )}]`,
    })
    .from(staffMember)
    .innerJoin(latest, eq(latest.staffId, staffMember.id))
    .innerJoin(institution, eq(institution.id, latest.institutionId))
    .leftJoin(staffFile, and(eq(staffFile.staffId, staffMember.id), eq(staffFile.kind, "emirates_id")))
    .where(and(or(...given.map((g) => g.test)), except ? ne(staffMember.id, except) : undefined))
    .orderBy(asc(sql`lower(${staffMember.fullName})`), asc(staffMember.id))
    .limit(SHOWN);
  return rows.map(({ hits, ...r }) => ({ ...r, same: given.flatMap((g, i) => (hits[i] ? [g.what] : [])) }));
}

/**
 * Who Raiz knows already, while H4's form is filled: their name, where and since or until when, what is the same, and
 * where to go: their profile here, or a new employment here once they have left the other. Nothing else of them.
 */
export async function samePeople(user: AuthUser, { institutionId, ...typed }: Typed & { institutionId: string }) {
  if (!authorize(user, "hr.manage", { institutionId }).ok) return [];
  const day = today();
  return (await matching(db(), institutionId, typed)).map((p) => ({
    id: p.id,
    name: p.name,
    same: p.same,
    where: p.lastDay
      ? `${p.lastDay < day ? "left" : "leaves"} ${p.institutionName} on ${formatDate(p.lastDay)}`
      : p.joinedOn > day
        ? `starts at ${p.institutionName} on ${formatDate(p.joinedOn)}`
        : `employed by ${p.institutionName}`,
    href:
      p.institutionId === institutionId
        ? `/hr/staff/${p.employmentId}`
        : p.lastDay && p.lastDay < day
          ? `/hr/staff/new?institution=${institutionId}&person=${p.id}`
          : null,
  }));
}
export type Same = Awaited<ReturnType<typeof samePeople>>[number];

/** The columns of each section: what its switch opens, its save writes and its `seen` stands for. */
export const SECTION_COLUMNS = {
  person: ["fullName", "dob", "gender", "nationality", "mobile", "emergencyMobile", "email", "photoPath"],
  job: ["jobTitleId", "departmentId", "joinedOn", "contractType", "probationEnds", "contractEnds", "ministryNo"],
  bank: ["bank", "iban"],
} as const satisfies Record<StaffSection, readonly (keyof StaffRecord)[]>;
export const sectionOf = (m: StaffRecord, section: StaffSection) => SECTION_COLUMNS[section].map((c) => m[c]);

/** The login of a record and its roles at each institution of the group (H3). */
export async function loginOf(userId: string | null) {
  const [places, held, profile] = await Promise.all([
    db().select({ id: institution.id, name: institution.name }).from(institution).orderBy(asc(institution.name)),
    userId ? db().select().from(staffAccess).where(eq(staffAccess.userId, userId)) : [],
    userId ? db().select({ role: userProfile.role }).from(userProfile).where(eq(userProfile.userId, userId)) : [],
  ]);
  return {
    superAdmin: profile[0]?.role === "super_admin",
    places: places.map((p) => ({ ...p, held: held.filter((h) => h.institutionId === p.id).map((h) => h.role) })),
  };
}

/** Everything on one profile (H3), by the employment's id; null for an unknown id or a bare name. */
export async function staffRecord(id: string) {
  const [row] = await db()
    .select({ member: RECORD, institutionName: institution.name, institutionTone: institution.tone })
    .from(staffEmployment)
    .innerJoin(staffMember, itsPerson)
    .innerJoin(institution, eq(institution.id, staffEmployment.institutionId))
    .where(and(eq(staffEmployment.id, id), isNotNull(staffEmployment.joinedOn)));
  if (!row) return null;
  const [lists, salaries, files, employments] = await Promise.all([
    hrLists(row.member.institutionId),
    salariesOf(id),
    filesOf(id),
    employmentsOf(row.member.staffId),
  ]);
  return { ...row, lists, salaries, files, employments };
}

/**
 * Somebody neither institution employs any more, with what is their own, for a new employment (H4). Null for anybody
 * else: until the last working day is over, only the HR that employs them reads their details, documents and bank.
 */
export async function personToStart(staffId: string) {
  const [latest] = await employmentsOf(staffId);
  return latest?.lastDay && latest.lastDay < today() ? staffRecord(latest.id) : null;
}
