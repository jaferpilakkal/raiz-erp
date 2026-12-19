import { sql } from "drizzle-orm";
import { renderNumber } from "@/lib/applications/admission-no";
import type { Tx } from "@/lib/db/client";
import { feeYear } from "@/lib/db/fee-plan";
import { numberColumns, type NumberKind } from "@/lib/db/numbers";
import { institution } from "@/lib/db/schema";
import { termOf } from "@/lib/fees/terms";

/** The format's numbers are used up for this year (its counter outgrew 40 characters): set a longer one on screen 10. */
export class NoNumbersLeft extends Error {
  readonly code = "no_numbers_left";
}

/**
 * Issues the next receipt or credit-note number inside the caller's transaction (ADR-027). One statement makes the
 * counter row on first use or adds one to it, never below the institution's first number; the row stays locked until
 * the caller commits, so collectors queue, and a rollback gives the number back. `on` (the payment date) gives {T}.
 */
export async function takeNumber(
  tx: Tx,
  p: { institutionId: string; kind: NumberKind; academicYearId: string; on: string },
): Promise<string> {
  const { format, start } = numberColumns(p.kind);
  const [r] = await tx.execute<{ n: number; format: string }>(sql`
    with taken as (
      insert into number_counter (institution_id, kind, academic_year_id, last)
      select ${institution.id}, ${p.kind}::number_kind, ${p.academicYearId}::uuid, ${start}
      from ${institution} where ${institution.id} = ${p.institutionId}::uuid
      on conflict (institution_id, kind, academic_year_id)
        do update set last = greatest(number_counter.last + 1, excluded.last)
      returning last
    )
    select taken.last as n, ${format} as format
    from taken, ${institution} where ${institution.id} = ${p.institutionId}::uuid`);
  if (!r) throw new Error("No such institution");
  const year = await feeYear(tx, p.academicYearId);
  const no = renderNumber(r.format, Number(year.startDate.slice(0, 4)), termOf(p.on, year), r.n);
  if (!no) throw new NoNumbersLeft(`No ${p.kind.replace("_", " ")} numbers left in ${r.format} this year`);
  return no;
}
