// Screen 12 reads: the students list and the opened student's record (M9a).
import { eq } from "drizzle-orm";
import { db } from "./client";
import { enrolment } from "./schema";

/** Whose enrolment it is and where: every screen 12 action is authorized against this institution. */
export const enrolmentScope = async (id: string) =>
  (
    await db()
      .select({ institutionId: enrolment.institutionId, studentId: enrolment.studentId })
      .from(enrolment)
      .where(eq(enrolment.id, id))
  )[0] ?? null;
