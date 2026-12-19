// The staff list and a staff profile (H2, H3). A row without a joining date is only a name (ADR-046) and is not listed.
import { and, asc, desc, eq, exists, gte, inArray, isNotNull, isNull, lt, or, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { ROLE_LABEL, type Role } from "@/lib/authz";
import { db, type Db, type Tx } from "@/lib/db/client";
import {
  hrListItem,
  institution,
  staffAccess,
  staffFile,
  staffMember,
  staffSalary,
  staffSalaryAllowance,
  userProfile,
} from "@/lib/db/schema";
import type { StaffFilters, StaffSection } from "@/lib/validators/hr";

/** Employed on a day: their last working day is not over yet. */
export const employedOn = (day: string) => or(isNull(staffMember.lastDay), gte(staffMember.lastDay, day));

/** The Teacher role of a person's login at an institution: whoever has it is on that institution's teachers list. */
export const teachesAt = (institutionId: string) =>
  db()
    .select({ one: sql`1` })
    .from(staffAccess)
    .where(
      and(
        eq(staffAccess.userId, staffMember.userId),
        eq(staffAccess.institutionId, institutionId),
        eq(staffAccess.role, "teacher"),
      ),
    );

/** Who can be given a division (§4.2): whoever has the Teacher role there, or a name typed in Masters before HR. */
export const classTeacherOf = (institutionId: string) =>
  and(
    eq(staffMember.isActive, true),
    or(
      and(isNull(staffMember.joinedOn), isNull(staffMember.userId), eq(staffMember.institutionId, institutionId)),
      exists(teachesAt(institutionId)),
    ),
  )!;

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

export async function staffList(institutionId: string, f: StaffFilters, today: string) {
  const rows = await db()
    .select({
      id: staffMember.id,
      name: staffMember.fullName,
      userId: staffMember.userId,
      joinedOn: sql<string>`${staffMember.joinedOn}`,
      lastDay: staffMember.lastDay,
      leavingReason: staffMember.leavingReason,
      contractEnds: staffMember.contractEnds,
      ministryNo: staffMember.ministryNo,
      jobTitle: title.name,
      department: department.name,
    })
    .from(staffMember)
    .innerJoin(title, eq(title.id, staffMember.jobTitleId))
    .innerJoin(department, eq(department.id, staffMember.departmentId))
    .where(
      and(
        eq(staffMember.institutionId, institutionId),
        isNotNull(staffMember.joinedOn),
        f.status === "active" ? employedOn(today) : lt(staffMember.lastDay, today),
        f.department ? eq(staffMember.departmentId, f.department) : undefined,
        f.jobTitle ? eq(staffMember.jobTitleId, f.jobTitle) : undefined,
      ),
    )
    .orderBy(asc(sql`lower(${staffMember.fullName})`), asc(staffMember.id));
  const ids = rows.map((r) => r.id);
  const [files, roles] = await Promise.all([
    ids.length
      ? db()
          .select({ staffId: staffFile.staffId, kind: staffFile.kind, expiresOn: staffFile.expiresOn })
          .from(staffFile)
          .where(inArray(staffFile.staffId, ids))
      : [],
    rolesByUser(rows.flatMap((r) => r.userId ?? [])),
  ]);
  return rows.map((r) => ({
    ...r,
    roles: r.userId ? (roles.get(r.userId) ?? "") : "",
    files: files.filter((x) => x.staffId === r.id),
  }));
}
export type StaffRow = Awaited<ReturnType<typeof staffList>>[number];

/** A person's salaries, the newest first, each with what its allowances come to by kind. */
export async function salariesOf(staffId: string, q: Db | Tx = db()) {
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
    .where(eq(staffSalary.staffId, staffId))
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

export const filesOf = (staffId: string, q: Db | Tx = db()) =>
  q
    .select({ kind: staffFile.kind, number: staffFile.number, expiresOn: staffFile.expiresOn, path: staffFile.path })
    .from(staffFile)
    .where(eq(staffFile.staffId, staffId))
    .orderBy(asc(staffFile.kind));
export type StaffFileRow = Awaited<ReturnType<typeof filesOf>>[number];

type Member = typeof staffMember.$inferSelect;
/** The columns of each section: what its switch opens, its save writes and its `seen` stands for. */
export const SECTION_COLUMNS = {
  person: ["fullName", "dob", "gender", "nationality", "mobile", "emergencyMobile", "email", "photoPath"],
  job: ["jobTitleId", "departmentId", "joinedOn", "contractType", "probationEnds", "contractEnds", "ministryNo"],
  bank: ["bank", "iban"],
} as const satisfies Record<StaffSection, readonly (keyof Member)[]>;
export const sectionOf = (m: Member, section: StaffSection) => SECTION_COLUMNS[section].map((c) => m[c]);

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

/** Everything on one person's page (H3); null for an unknown id or a bare name. */
export async function staffRecord(id: string) {
  const [row] = await db()
    .select({ member: staffMember, institutionName: institution.name, institutionTone: institution.tone })
    .from(staffMember)
    .innerJoin(institution, eq(institution.id, staffMember.institutionId))
    .where(and(eq(staffMember.id, id), isNotNull(staffMember.joinedOn)));
  if (!row) return null;
  const [lists, salaries, files] = await Promise.all([hrLists(row.member.institutionId), salariesOf(id), filesOf(id)]);
  return { ...row, lists, salaries, files };
}
