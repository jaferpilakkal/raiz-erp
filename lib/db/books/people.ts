// Who "a person" is in the books: somebody on the staff list (plan M18, decision 9).
import { and, asc, eq, exists, inArray, isNotNull, or, sql } from "drizzle-orm";
import type { Person } from "@/lib/books/forms";
import { today } from "@/lib/db/applications";
import type { Db, Tx } from "@/lib/db/client";
import { employedOn, itsPerson, notLeft } from "@/lib/db/hr/staff";
import { bookParty, staffAccess, staffEmployment, staffMember, userProfile } from "@/lib/db/schema";

/**
 * Who an institution's books can name: the people it employs, and whoever has a login there. `id` is the person's,
 * or the login's while HR has not joined it to one.
 */
export const peopleOf = (q: Db | Tx, institutionId: string) =>
  q
    .select({
      id: sql<string>`coalesce(${staffMember.id}, ${userProfile.userId})`,
      name: sql<string>`coalesce(${staffMember.fullName}, ${userProfile.fullName})`.as("name"),
      /** Their job there and since when, which tells two people of one name apart. */
      job: sql<string | null>`(select concat_ws(', ', j.name, 'joined ' || to_char(e.joined_on, 'FMDD Mon YYYY'))
        from staff_employment e left join hr_list_item j on j.id = e.job_title_id
        where e.staff_id = ${staffMember.id} and e.institution_id = ${institutionId} and e.joined_on is not null
        order by e.joined_on desc limit 1)`,
      /** What still tells them apart when the job and the day are the same too: their email, else the end of their mobile number. */
      mark: sql<string | null>`coalesce(${staffMember.email},
        (select u.email from auth.users u where u.id = ${userProfile.userId}),
        'mobile ending ' || right(${staffMember.mobile}, 4))`,
    })
    .from(staffMember)
    .fullJoin(userProfile, eq(userProfile.userId, staffMember.userId))
    .where(
      or(
        exists(
          q
            .select({ one: sql`1` })
            .from(staffEmployment)
            .where(
              and(
                itsPerson,
                eq(staffEmployment.institutionId, institutionId),
                isNotNull(staffEmployment.joinedOn),
                employedOn(today()),
              ),
            ),
        ),
        and(
          notLeft(today()),
          eq(userProfile.isActive, true),
          inArray(
            userProfile.userId,
            q.select({ id: staffAccess.userId }).from(staffAccess).where(eq(staffAccess.institutionId, institutionId)),
          ),
        ),
      ),
    )
    .orderBy(asc(sql`name`));

/** Everybody a form can pick: the directors and the staff. A name that two of them have says which is which. */
export async function pickable(q: Db | Tx, institutionId: string): Promise<Person[]> {
  const [directors, staff] = await Promise.all([
    q
      .select({ id: bookParty.id, name: sql<string>`${bookParty.name}` })
      .from(bookParty)
      .where(
        and(eq(bookParty.institutionId, institutionId), eq(bookParty.kind, "director"), eq(bookParty.isActive, true)),
      )
      .orderBy(asc(bookParty.name)),
    peopleOf(q, institutionId),
  ]);
  const about = (p: (typeof staff)[number]) => {
    const others = staff.filter((o) => o.id !== p.id && o.name.toLowerCase() === p.name.toLowerCase());
    return ["staff", others.length > 0 && p.job, others.some((o) => o.job === p.job) && p.mark]
      .filter(Boolean)
      .join(", ");
  };
  return [
    ...directors.map((p) => ({ value: p.id, label: `${p.name} (director)`, name: p.name, kind: "director" as const })),
    ...staff.map((p) => ({
      value: p.id,
      label: `${p.name} (${about(p)})`,
      name: p.name,
      kind: "staff" as const,
    })),
  ];
}
