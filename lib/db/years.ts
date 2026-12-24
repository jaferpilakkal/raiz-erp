// Each institution's own academic years (ADR-048) as the pages read them: the year an institution opens on, and every
// institution's year of the name picked. The rules are lib/years.ts; `day` is today in the UAE.
import { and, asc, eq, exists, gt, inArray, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { institutionsFor, type Action, type AuthUser } from "@/lib/authz";
import { billedMonths, bitsOf, monthAt } from "@/lib/fees/terms";
import { openingYear, yearOn } from "@/lib/years";
import { db, type Db, type Tx } from "./client";
import { academicYear } from "./schema";

/** Every year of these institutions (null: of all), oldest first. */
export async function yearsOf(institutionIds: readonly string[] | null, q: Db | Tx = db()) {
  return q
    .select({
      id: academicYear.id,
      institutionId: academicYear.institutionId,
      label: academicYear.label,
      startDate: academicYear.startDate,
      endDate: academicYear.endDate,
      termMonths: academicYear.termMonths,
      openOnForm: academicYear.openOnForm,
      reregOpens: academicYear.reregOpens,
      reregCloses: academicYear.reregCloses,
      reregOpenedAt: academicYear.reregOpenedAt,
      hasChildren: sql<boolean>`exists (select 1 from enrolment e where e.academic_year_id = "academic_year"."id")`,
    })
    .from(academicYear)
    .where(institutionIds ? inArray(academicYear.institutionId, [...institutionIds]) : undefined)
    .orderBy(asc(academicYear.startDate), asc(academicYear.institutionId));
}
export type InstitutionYear = Awaited<ReturnType<typeof yearsOf>>[number];

/**
 * What each of an institution's years has of the fees, by year id: `set` when every grade switched on has tuition in it
 * (screen 10's "Fees: Set"), `any` when it has a tuition, fee type or bus price at all.
 */
export async function yearFees(institutionId: string, q: Db | Tx = db()) {
  const own = sql`"academic_year"."id"`;
  const grades = sql`select 1 from grade g join program p on p.id = g.program_id
    where g.institution_id = "academic_year"."institution_id" and g.is_active and p.is_active`;
  const rows = await q
    .select({
      id: academicYear.id,
      set: sql<boolean>`exists (${grades}) and not exists (${grades}
        and not exists (select 1 from tuition_rate t where t.grade_id = g.id and t.academic_year_id = ${own}))`,
      any: sql<boolean>`exists (select 1 from tuition_rate t where t.academic_year_id = ${own})
        or exists (select 1 from fee_type f where f.academic_year_id = ${own})
        or exists (select 1 from transport_rate r where r.academic_year_id = ${own})`,
    })
    .from(academicYear)
    .where(eq(academicYear.institutionId, institutionId));
  return new Map(rows.map((r) => [r.id, r]));
}

/** One year of each institution: the one `pick` takes from its own. */
const each = (years: InstitutionYear[], pick: (own: InstitutionYear[]) => InstitutionYear | null) =>
  [...new Set(years.map((y) => y.institutionId))].flatMap(
    (i) => pick(years.filter((y) => y.institutionId === i)) ?? [],
  );
const opening = (years: InstitutionYear[], day: string) => each(years, (own) => openingYear(own, day));

/** The year each of these institutions' pages open on: one per institution that has any. */
export const openingYears = async (institutionIds: readonly string[] | null, day: string, q: Db | Tx = db()) =>
  opening(await yearsOf(institutionIds, q), day);

/** Each institution's opening year and the ones after it, by id. */
export async function yearsFromOpening(institutionIds: readonly string[] | null, day: string) {
  const years = await yearsOf(institutionIds);
  const from = new Map(opening(years, day).map((y) => [y.institutionId, y.startDate]));
  return years.filter((y) => y.startDate >= from.get(y.institutionId)!).map((y) => y.id);
}

/**
 * The years a form may be for, oldest first: the ones ticked open on the parent form. The office's Manual entry has the
 * institution's current year as well, so a child who joins once the form has closed can still be entered, and the one
 * its pages open on while the current one has no children yet.
 */
export async function formYears(
  institutionIds: readonly string[] | null,
  manual: boolean,
  day: string,
  q: Db | Tx = db(),
) {
  const years = await yearsOf(institutionIds, q);
  const also = manual ? [...opening(years, day), ...each(years, (own) => yearOn(own, day))] : [];
  return years.filter((y) => y.openOnForm || also.includes(y));
}

/** The years before these, each at the same institution as the one it comes before. */
export async function yearsBefore(yearIds: string[]) {
  const after = alias(academicYear, "after_it");
  const rows = await db()
    .select({ id: academicYear.id })
    .from(academicYear)
    .where(
      exists(
        db()
          .select({ one: sql`1` })
          .from(after)
          .where(
            and(
              inArray(after.id, yearIds),
              eq(after.institutionId, academicYear.institutionId),
              gt(after.startDate, academicYear.startDate),
            ),
          ),
      ),
    );
  return rows.map((r) => r.id);
}

/** Each name once, in the order given. */
export const namesOf = (years: { label: string }[]) => [...new Set(years.map((y) => y.label))];

/** The names of these years, for the head of a printed list. */
export const yearNames = async (ids: string[]) =>
  namesOf(
    await db()
      .select({ label: academicYear.label })
      .from(academicYear)
      .where(inArray(academicYear.id, ids))
      .orderBy(asc(academicYear.startDate)),
  );

/**
 * A list's year picker: the names of the shown institutions' years, newest first, and the years the list reads. Two
 * years of one name are picked together, each institution's own. Without a known name it opens on each institution's
 * opening year; while those have different names no name is chosen (`value` "") and the picker offers "Current".
 * `labels` are the names of the years read, `coming` says they all follow the opening one, and `months` are the
 * calendar months they bill, "2027-04" first.
 */
export async function pickYears(
  user: AuthUser,
  action: Action,
  f: { institutionId?: string; year?: string },
  day: string,
) {
  const mine = institutionsFor(user, action);
  const shown = f.institutionId ? [f.institutionId].filter((i) => !mine || mine.includes(i)) : mine;
  const years = await yearsOf(shown);
  const open = opening(years, day);
  const names = namesOf(years).reverse();
  const current = namesOf(open);
  const value = f.year && names.includes(f.year) ? f.year : current.length === 1 ? current[0]! : "";
  const picked = value ? years.filter((y) => y.label === value) : open;
  const from = new Map(open.map((y) => [y.institutionId, y.startDate]));
  return {
    names,
    value,
    differ: current.length > 1,
    yearIds: picked.map((y) => y.id),
    labels: namesOf(picked),
    coming: picked.length > 0 && picked.every((y) => y.startDate > from.get(y.institutionId)!),
    months: [
      ...new Set(picked.flatMap((y) => bitsOf(billedMonths(y.termMonths)).map((b) => monthAt(b, y.startDate)))),
    ].sort(),
  };
}
