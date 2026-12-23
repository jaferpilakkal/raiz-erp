// The parent's Leave (P6): a child's requests, and the days away of the year as the class teacher recorded them.
import { desc, eq } from "drizzle-orm";
import { db } from "@/lib/db/client";
import { holidaysOf } from "@/lib/db/hr/leave";
import { leaveRequest } from "@/lib/db/schema";
import { absencesOf } from "@/lib/db/teachers/absences";
import { leaveDays } from "@/lib/hr/days";
import type { FamilyYear } from "./children";

/** Of one year the family's scope gave: the caller has asked it. */
export async function familyLeave(card: FamilyYear, day: string) {
  const [requests, holidays, absences] = await Promise.all([
    db()
      .select({
        id: leaveRequest.id,
        from: leaveRequest.fromDate,
        to: leaveRequest.toDate,
        half: leaveRequest.halfDay,
        reason: leaveRequest.reason,
        outcome: leaveRequest.outcome,
        answerReason: leaveRequest.answerReason,
      })
      .from(leaveRequest)
      .where(eq(leaveRequest.enrolmentId, card.enrolmentId))
      .orderBy(desc(leaveRequest.askedAt), desc(leaveRequest.id)),
    holidaysOf(card.institutionId),
    absencesOf(card.enrolmentId, card.institutionId, day),
  ]);
  return {
    // as `askLeave` asks it: a child with a class still to be given has no teacher to answer
    canAsk: card.status === "enrolled",
    requests: requests.map((r) => ({ ...r, days: leaveDays(r, holidays) })),
    figures: absences.figures,
    days: absences.rows,
  };
}
