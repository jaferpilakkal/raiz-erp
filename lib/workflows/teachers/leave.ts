// "Add leave" (T4): the leave through HR's own writer and, for a long leave of a class teacher, the acting place,
// in one transaction: both are saved, or neither.
import { and, eq } from "drizzle-orm";
import { authorize, type AuthUser } from "@/lib/authz";
import { today } from "@/lib/db/applications";
import { classTeacherOf, employmentsOf } from "@/lib/db/hr/staff";
import { staffMember } from "@/lib/db/schema";
import { classesOf } from "@/lib/db/teachers/list";
import { employmentOn } from "@/lib/hr/days";
import { actingClass } from "@/lib/teachers/classes";
import type { TeacherLeaveInput } from "@/lib/validators/teachers";
import { done, fail, run, type BooksResult } from "@/lib/workflows/books/run";
import { addLeaveIn } from "@/lib/workflows/hr/leave";
import { nameActing } from "./acting";

const NOT_THERE = fail("not_found", "This person is not available to you.");

export async function addTeacherLeave(actor: AuthUser, input: TeacherLeaveInput): Promise<BooksResult> {
  const { institutionId, staffId, acting, from, to, half, long } = input;
  const at = { institutionId };
  if (!authorize(actor, "leave.enter", at).ok || !authorize(actor, "teachers.manage", at).ok) return NOT_THERE;
  const day = today();
  // the class as the form saw it; `nameActing` checks it again under its lock
  const room = long ? actingClass(await classesOf(institutionId, [staffId], day), { from, to }, day) : undefined;
  if (room && !acting) return fail("acting_needed", `Choose the acting class teacher of ${room.label}.`);

  return run(actor.id, "leave", async (tx) => {
    const [listed] = await tx
      .select({ id: staffMember.id })
      .from(staffMember)
      .where(and(eq(staffMember.id, staffId), classTeacherOf(institutionId)));
    if (!listed) return NOT_THERE;
    // the leave lands on the employment they have now
    const employment = employmentOn(await employmentsOf(staffId, tx), day);
    if (!employment) return NOT_THERE;
    const leave = await addLeaveIn(tx, actor, {
      employmentId: employment.id,
      at: institutionId,
      from,
      to,
      half,
      long,
    });
    if (!leave.ok) return leave;
    if (!room) return done;
    return nameActing(tx, actor, { institutionId, divisionId: room.divisionId, leaveId: leave.id, staffId: acting! });
  });
}
