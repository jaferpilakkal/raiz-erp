import { sql } from "drizzle-orm";
import type { Tx } from "@/lib/db/client";
import { printNumber, SERIES, seriesYear, type NumberKind } from "@/lib/db/numbers";
import { institution } from "@/lib/db/schema";

/** The format's numbers are used up for this year (its counter outgrew 40 characters): set a longer one on screen 10. */
export class NoNumbersLeft extends Error {
  readonly code = "no_numbers_left";
}

/**
 * Issues the next receipt or credit-note number inside the caller's transaction (ADR-027), from the series of the year
 * that `on` is in: the day the money is received, or the credit note is issued. One statement makes the counter row on
 * first use or adds one to it, never below the year's first number; the row stays locked until the caller commits, so
 * collectors queue, and a rollback gives the number back. `on` gives {T} too.
 */
export async function takeNumber(tx: Tx, p: { institutionId: string; kind: NumberKind; on: string }): Promise<string> {
  const year = await seriesYear(tx, p.institutionId, p.on);
  if (!year) throw new Error("The institution has no academic year");
  const { format, first } = SERIES[p.kind];
  const [r] = await tx.execute<{ n: number; format: string }>(sql`
    with taken as (
      insert into number_counter (institution_id, kind, academic_year_id, last)
      values (${p.institutionId}::uuid, ${p.kind}::number_kind, ${year.id}::uuid, ${year[first]}::int)
      on conflict (institution_id, kind, academic_year_id)
        do update set last = greatest(number_counter.last + 1, excluded.last)
      returning last
    )
    select taken.last as n, ${format} as format
    from taken, ${institution} where ${institution.id} = ${p.institutionId}::uuid`);
  const no = printNumber(r!.format, year, p.on, r!.n);
  if (!no) throw new NoNumbersLeft(`No ${p.kind.replace("_", " ")} numbers left in ${r!.format} this year`);
  return no;
}
