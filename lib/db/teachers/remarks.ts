// Remarks and appreciations about a teacher (T3, T11): live ones only, the newest first.
import { and, desc, eq, isNull, type SQL } from "drizzle-orm";
import type { AuthUser } from "@/lib/authz";
import { db, type Db, type Tx } from "@/lib/db/client";
import { staffMember, teacherRemark, userProfile } from "@/lib/db/schema";

const own = {
  id: teacherRemark.id,
  kind: teacherRemark.kind,
  text: teacherRemark.text,
  fileName: teacherRemark.fileName,
  addedAt: teacherRemark.addedAt,
};
const live = (where: SQL | undefined) => and(isNull(teacherRemark.removedAt), where);
const newest = [desc(teacherRemark.addedAt), desc(teacherRemark.id)];

/** A teacher's profile (T3): what one institution wrote, with who wrote it. The page checks the reader. */
export const remarksOf = (staffId: string, institutionId: string, q: Db | Tx = db()) =>
  q
    .select({ ...own, path: teacherRemark.path, addedBy: userProfile.fullName })
    .from(teacherRemark)
    .leftJoin(userProfile, eq(userProfile.userId, teacherRemark.addedBy))
    .where(live(and(eq(teacherRemark.staffId, staffId), eq(teacherRemark.institutionId, institutionId))))
    .orderBy(...newest);
export type RemarkRow = Awaited<ReturnType<typeof remarksOf>>[number];

/** My page (T11): the person's own, of every institution, without the writer. */
export const myRemarks = (staffId: string) =>
  db()
    .select(own)
    .from(teacherRemark)
    .where(live(eq(teacherRemark.staffId, staffId)))
    .orderBy(...newest);

/** My page's teacher parts: null for a login without the Teacher role at any institution, which sees none of them. */
export const myTeacherRemarks = async (user: Pick<AuthUser, "grants">, staffId: string) =>
  user.grants.some((g) => g.role === "teacher") ? myRemarks(staffId) : null;

/** A remark's file, with whom it is about; null when there is none. */
export async function remarkFile(id: string) {
  const [r] = await db()
    .select({ path: teacherRemark.path, institutionId: teacherRemark.institutionId, userId: staffMember.userId })
    .from(teacherRemark)
    .innerJoin(staffMember, eq(staffMember.id, teacherRemark.staffId))
    .where(live(eq(teacherRemark.id, id)));
  return r ?? null;
}
