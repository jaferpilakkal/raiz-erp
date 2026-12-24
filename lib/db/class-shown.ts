// Next year's class of a child at Raiz this year is the parents' to see from its first day (stage 5, Y7). Their own pages
// ask it of the family's years (`familyYears`); here the mail and the money documents ask it of the database.
import { and, eq, exists, gt, inArray, lt, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { today } from "./applications";
import { db } from "./client";
import { academicYear, division, enrolment } from "./schema";

const wasPlace = alias(enrolment, "was_place");
const wasYear = alias(academicYear, "was_year");

/** Whether the class of the row's enrolment is still to be shown; the query joins the enrolment's year. */
export const classWaits = (day = today()) =>
  and(
    gt(academicYear.startDate, day),
    exists(
      db()
        .select({ id: wasPlace.id })
        .from(wasPlace)
        .innerJoin(wasYear, eq(wasYear.id, wasPlace.academicYearId))
        .where(
          and(
            eq(wasPlace.studentId, enrolment.studentId),
            inArray(wasPlace.status, ["approved", "enrolled"]),
            lt(wasYear.startDate, academicYear.startDate),
          ),
        ),
    ),
  )!;

/** The class as a receipt, credit note or refund letter prints it; the query joins the division too. */
export const printedDivision = () => sql<string | null>`case when ${classWaits()} then null else ${division.name} end`;
