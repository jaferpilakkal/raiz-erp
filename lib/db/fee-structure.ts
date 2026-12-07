import { and, asc, eq } from "drizzle-orm";
import type { FeeStructure } from "@/lib/fees";
import type { Term } from "@/lib/fees/terms";
import { db, type Tx } from "./client";
import { area, feeType, feeTypeAmount, transportRate, tuitionRate } from "./schema";

/** What the letter prints for a fee type: its name plus "fee", unless the name already ends in "fee". */
export const feeLabel = (name: string) => (/\bfee$/i.test(name) ? name : `${name} fee`);

/** No tuition rate for the grade this year: the masters are not set up yet, so there is nothing to price. */
export class NoTuitionRate extends Error {}

/** The fee structure for one institution + year + grade, as the fee engine takes it. Throws if the grade has no tuition. */
export async function loadFeeStructure(
  institutionId: string,
  academicYearId: string,
  gradeId: string,
  q: Tx | ReturnType<typeof db> = db(),
): Promise<FeeStructure> {
  const [tuition] = await q
    .select()
    .from(tuitionRate)
    .where(
      and(
        eq(tuitionRate.institutionId, institutionId),
        eq(tuitionRate.academicYearId, academicYearId),
        eq(tuitionRate.gradeId, gradeId),
      ),
    );
  if (!tuition) throw new NoTuitionRate("No tuition rate for this grade, institution and year");
  const types = await q
    .select({ type: feeType, amount: feeTypeAmount.amount })
    .from(feeType)
    .innerJoin(feeTypeAmount, and(eq(feeTypeAmount.feeTypeId, feeType.id), eq(feeTypeAmount.gradeId, gradeId)))
    .where(
      and(
        eq(feeType.institutionId, institutionId),
        eq(feeType.academicYearId, academicYearId),
        eq(feeType.isActive, true),
      ),
    )
    .orderBy(asc(feeType.sortOrder));
  return {
    tuition: { annualNew: tuition.annualNew, annualRereg: tuition.annualRereg },
    feeTypes: types.map(({ type, amount }) => ({
      key: type.id,
      label: feeLabel(type.name),
      basis: type.chargeBasis,
      appliesTo: type.appliesTo,
      amount,
      // the type's own months or term (ADR-038); the engine reads the full year and Term 1 when absent
      months: type.monthMask,
      term: (type.term ?? undefined) as Term | undefined,
    })),
  };
}

/** The chosen area's monthly rate at this institution and year; null when the institution does not price that area. */
export async function loadTransport(
  institutionId: string,
  academicYearId: string,
  areaId: string,
  q: Tx | ReturnType<typeof db> = db(),
) {
  const [row] = await q
    .select({ area: area.name, monthly: transportRate.monthlyFee })
    .from(transportRate)
    .innerJoin(area, eq(area.id, transportRate.areaId))
    .where(
      and(
        eq(transportRate.institutionId, institutionId),
        eq(transportRate.academicYearId, academicYearId),
        eq(transportRate.areaId, areaId),
      ),
    );
  return row ?? null;
}
