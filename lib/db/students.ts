// Screen 12 reads: the students list and the opened student's record (M9a).
import { eq } from "drizzle-orm";
import { db } from "./client";
import { enrolment } from "./schema";

/** The institution an enrolment belongs to: the scope every screen 12 action is authorized against. */
export const enrolmentInstitution = async (id: string) =>
  (await db().select({ i: enrolment.institutionId }).from(enrolment).where(eq(enrolment.id, id)))[0]?.i ?? null;
