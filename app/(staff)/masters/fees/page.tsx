import { and, asc, eq, inArray } from "drizzle-orm";
import Link from "next/link";
import { Fragment } from "react";
import { ActionForm } from "@/components/ActionForm";
import { Card, cardTable } from "@/components/Card";
import { choiceClass, Field, inputClass, legendClass } from "@/components/Field";
import { LinkPending } from "@/components/LinkPending";
import { LockSection } from "@/components/LockSection";
import { TAB, TAB_ROW } from "@/components/NavTabs";
import { Empty } from "@/components/ui/empty";
import { Money } from "@/components/ui/money";
import { addFeeTypeAction, copyFeesAction, saveFeeTableAction, saveTransportAction } from "@/lib/actions/masters";
import { unlockAction } from "@/lib/actions/unlock";
import { db } from "@/lib/db/client";
import {
  academicYear,
  area,
  feeType,
  feeTypeAmount,
  grade,
  institution,
  institutionProgram,
  program,
  transportRate,
  tuitionRate,
} from "@/lib/db/schema";
import { SIBLING_DISCOUNT, tuitionBreakdown } from "@/lib/fees";
import { formatAdmissionType, formatGrade, formatYear } from "@/lib/format";

const CHARGED = { one_time: "One-time", monthly: "Monthly × 10" } as const;
const APPLIES = {
  new_admissions: "All · new admissions only",
  all_in_grade: "All students in the grade",
  selected: "Selected students",
} as const;
const cell = "text-right";
const sub = "text-xs font-normal text-muted-foreground";
const hint = "mt-3 text-xs text-muted-foreground";
// the fee table has many columns: a little less room per cell, and the grade column stays on one line
const wide = `${cardTable} [&_td]:px-2 [&_th]:px-2 [&_td:first-child]:whitespace-nowrap [&_td:first-child]:font-medium`;
const amountInput = `${inputClass} w-20! text-right`;
// screen 11's worked example from the client's FEE QUOTATIONS sheet; the fee engine works out the terms (its goldens)
const SIBLING_EXAMPLE = [
  ["Grades 1–6, new", 6500],
  ["Grades 7–9, new", 6800],
  ["Grades 7–9, re-registration", 6300],
] as const;
const Terms = ({ annual, sibling }: { annual: number; sibling?: boolean }) => {
  const t = tuitionBreakdown(annual, sibling ? [SIBLING_DISCOUNT] : []);
  return (
    <>
      <span className="whitespace-nowrap">
        {t.terms.map((x, i) => (
          <Fragment key={i}>
            {i > 0 && " · "}
            <Money value={x} bare />
          </Fragment>
        ))}
      </span>
      <br />
      <b>
        <Money value={t.net} bare />
      </b>
    </>
  );
};

/** Screen 11: every fee belongs to one institution and one academic year. */
export default async function FeesPage({ searchParams }: { searchParams: Promise<{ inst?: string; year?: string }> }) {
  const params = await searchParams;
  const [years, insts] = await Promise.all([
    db().select().from(academicYear).orderBy(asc(academicYear.startDate)),
    db().select().from(institution).orderBy(asc(institution.name)),
  ]);
  const year = years.find((y) => y.id === params.year) ?? years.find((y) => y.isCurrent) ?? years[0];
  const inst = insts.find((i) => i.id === params.inst) ?? insts[0];
  if (!year || !inst) return <p className="text-muted-foreground">Add an institution and an academic year first.</p>;
  const scope = (t: typeof feeType | typeof tuitionRate | typeof transportRate) =>
    and(eq(t.institutionId, inst.id), eq(t.academicYearId, year.id));

  const [grades, types, tuition, areas, rates] = await Promise.all([
    db()
      .select({ id: grade.id, name: grade.name })
      .from(grade)
      .innerJoin(program, eq(program.id, grade.programId))
      .innerJoin(
        institutionProgram,
        and(eq(institutionProgram.programId, grade.programId), eq(institutionProgram.institutionId, inst.id)),
      )
      .where(eq(grade.isActive, true))
      .orderBy(asc(program.name), asc(grade.sequence)),
    db().select().from(feeType).where(scope(feeType)).orderBy(asc(feeType.sortOrder)),
    db().select().from(tuitionRate).where(scope(tuitionRate)),
    db().select().from(area).where(eq(area.isActive, true)).orderBy(asc(area.name)),
    db().select().from(transportRate).where(scope(transportRate)),
  ]);
  const amounts = types.length
    ? await db()
        .select()
        .from(feeTypeAmount)
        .where(
          inArray(
            feeTypeAmount.feeTypeId,
            types.map((t) => t.id),
          ),
        )
    : [];
  const amountOf = (t: string, g: string) => amounts.find((a) => a.feeTypeId === t && a.gradeId === g)?.amount;
  const tuitionOf = (g: string) => tuition.find((t) => t.gradeId === g);
  const rateOf = (a: string) => rates.find((r) => r.areaId === a)?.monthlyFee;
  const priced = areas
    .filter((a) => rateOf(a.id) !== undefined)
    .sort((a, b) => rateOf(a.id)! - rateOf(b.id)! || a.name.localeCompare(b.name));
  const href = (i: string, y: string) => `?inst=${i}&year=${y}`;

  const header = (
    <tr>
      <th className="text-left">Grade</th>
      {types.map((t) => (
        <th key={t.id} className={cell}>
          {t.name}
          <br />
          <span className={sub}>
            {t.appliesTo === "new_admissions" ? "new only" : CHARGED[t.chargeBasis].toLowerCase()}
            {t.appliesTo === "selected" && " · selected"}
          </span>
        </th>
      ))}
      <th className={cell}>
        Tuition
        <br />
        <span className={sub}>new</span>
      </th>
      <th className={cell}>
        Tuition
        <br />
        <span className={sub}>re-registration</span>
      </th>
    </tr>
  );

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="mr-1 text-2xl font-semibold sm:text-[1.625rem]">Fees</h1>
        {years.map((y) => (
          <Link
            prefetch={false}
            key={y.id}
            href={href(inst.id, y.id)}
            aria-current={y.id === year.id ? "page" : undefined}
            className="rounded-full border border-input bg-card px-3 py-1 text-sm font-medium hover:border-primary aria-[current=page]:border-primary aria-[current=page]:bg-primary aria-[current=page]:text-white"
          >
            {formatYear(y.label, { ay: true })}
            <LinkPending />
          </Link>
        ))}
        {insts.length > 1 && (
          <div className="ml-auto">
            <ActionForm action={copyFeesAction.bind(null, inst.id, year.id)} submit="Copy from another centre">
              <select name="fromInstitutionId" aria-label="Copy from" className={`${inputClass} w-auto!`}>
                {insts
                  .filter((i) => i.id !== inst.id)
                  .map((i) => (
                    <option key={i.id} value={i.id}>
                      {i.name}
                    </option>
                  ))}
              </select>
            </ActionForm>
          </div>
        )}
      </div>

      <nav aria-label="Institution" className={TAB_ROW}>
        {insts.map((i) => (
          <Link
            prefetch={false}
            key={i.id}
            href={href(i.id, year.id)}
            aria-current={i.id === inst.id ? "page" : undefined}
            className={TAB}
          >
            {i.name}
            <LinkPending />
          </Link>
        ))}
      </nav>

      <LockSection
        key={`fees-${inst.id}-${year.id}`}
        title={`${inst.name} · ${formatYear(year.label, { ay: true })} · AED per grade`}
        onUnlock={unlockAction.bind(null, "masters", "fees", inst.id, year.id)}
        onSave={saveFeeTableAction.bind(null, inst.id, year.id)}
        view={
          <div className="overflow-x-auto">
            <table className={wide} data-testid="fee-table">
              <thead>{header}</thead>
              <tbody>
                {grades.map((g) => {
                  const t = tuitionOf(g.id);
                  return (
                    <tr key={g.id} className="border-t">
                      <td>{formatGrade(g.name)}</td>
                      {types.map((ft) => {
                        const a = amountOf(ft.id, g.id);
                        return (
                          <td key={ft.id} className={cell}>
                            {a === undefined ? <Empty /> : <Money value={a} bare />}
                          </td>
                        );
                      })}
                      <td className={cell}>{t ? <Money value={t.annualNew} bare /> : <Empty />}</td>
                      <td className={cell}>{t ? <Money value={t.annualRereg} bare /> : <Empty />}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            <p className={hint}>A dash means the fee type doesn&apos;t apply to that grade.</p>
          </div>
        }
        fields={
          <div className="overflow-x-auto">
            <table className={`${wide} [&_tr:hover]:bg-transparent`}>
              <thead>{header}</thead>
              <tbody>
                {grades.map((g) => (
                  <tr key={g.id}>
                    <td>{formatGrade(g.name)}</td>
                    {types.map((ft) => (
                      <td key={ft.id} className={cell}>
                        <input
                          name={`amount.${ft.id}.${g.id}`}
                          defaultValue={amountOf(ft.id, g.id) ?? ""}
                          aria-label={`${ft.name} ${formatGrade(g.name)}`}
                          inputMode="numeric"
                          className={amountInput}
                        />
                      </td>
                    ))}
                    {(["annualNew", "annualRereg"] as const).map((k) => (
                      <td key={k} className={cell}>
                        <input
                          name={`tuition.${g.id}.${k}`}
                          defaultValue={tuitionOf(g.id)?.[k] ?? ""}
                          aria-label={`Tuition ${formatAdmissionType(k === "annualNew" ? "new" : "re_registration")} ${formatGrade(g.name)}`}
                          inputMode="numeric"
                          className={amountInput}
                        />
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
            <p className={hint}>Whole dirhams. Leave a box empty for a dash.</p>
          </div>
        }
      />

      <div className="grid items-start gap-5 md:grid-cols-2">
        <LockSection
          key={`types-${inst.id}-${year.id}`}
          title={`Fee types · ${inst.name}`}
          onUnlock={unlockAction.bind(null, "masters", "fee_type", inst.id, year.id)}
          onSave={addFeeTypeAction.bind(null, inst.id, year.id)}
          view={
            <table className={cardTable}>
              <thead>
                <tr>
                  <th>Fee type</th>
                  <th>Charged</th>
                  <th>Applies to</th>
                </tr>
              </thead>
              <tbody>
                {types.map((t) => (
                  <tr key={t.id} className="border-t">
                    <td className="font-medium">{t.name}</td>
                    <td>{CHARGED[t.chargeBasis]}</td>
                    <td>{APPLIES[t.appliesTo]}</td>
                  </tr>
                ))}
                <tr className="border-t">
                  <td className="font-medium">Tuition</td>
                  <td>3 terms</td>
                  <td>All · the only fee discounts touch</td>
                </tr>
                <tr className="border-t">
                  <td className="font-medium">Transportation</td>
                  <td>Monthly × 10</td>
                  <td>Students who opt in</td>
                </tr>
              </tbody>
            </table>
          }
          fields={
            <div className="grid gap-4">
              <h3 className="font-semibold text-primary">+ New fee type</h3>
              <Field label="Name">
                <input name="name" placeholder="e.g. Lab fee" required className={inputClass} />
              </Field>
              <fieldset className="text-sm">
                <legend className={legendClass}>Charged</legend>
                <label className={choiceClass}>
                  <input type="radio" name="chargeBasis" value="one_time" defaultChecked /> One-time
                </label>
                <label className={choiceClass}>
                  <input type="radio" name="chargeBasis" value="monthly" /> Monthly (× 10)
                </label>
              </fieldset>
              <fieldset className="text-sm">
                <legend className={legendClass}>Applies to</legend>
                <label className={choiceClass}>
                  <input type="radio" name="appliesTo" value="all_in_grade" defaultChecked /> All students in the grade
                </label>
                <label className={choiceClass}>
                  <input type="radio" name="appliesTo" value="selected" /> Selected students only (officer adds it to a
                  student&apos;s fees)
                </label>
              </fieldset>
              <p className="text-xs text-muted-foreground">
                It appears as a new column above; enter an amount for each grade it applies to.
              </p>
            </div>
          }
        />

        <Card title="Fee rules">
          <table className={`${cardTable} [&_tr:hover]:bg-transparent`}>
            <tbody>
              {[
                ["Year", "10 billable months: Term 1 = 3, Term 2 = 4, Term 3 = 3"],
                [
                  "Terms",
                  "30% · 40% · 30% of tuition. Terms 1 and 2 round to whole dirhams; Term 3 takes the remainder",
                ],
                ["Registration", "New admissions only; 0 for re-registration"],
                ["Discounts", "Tuition only. Every other fee is always the standard amount"],
                [
                  "Sibling",
                  "10%, when a sibling who joined Raiz earlier is active at any Raiz institution; age is not checked; officer verifies",
                ],
                [
                  "Officer discount",
                  "Percent added to the sibling percent, then flat amount off tuition, split 30/40/30",
                ],
                ["Monthly fees", "× 10: transport and monthly fee types"],
                ["Rounding", "Whole dirhams everywhere, no fils"],
                [
                  "Changes",
                  "Apply to forms not yet approved, except lines an officer has changed for that student. Approved students keep their fee and letter",
                ],
              ].map(([k, v]) => (
                <tr key={k} className="border-t first:border-t-0">
                  <td className="pr-4 align-top font-medium whitespace-nowrap">{k}</td>
                  <td>{v}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      </div>

      <div className="grid items-start gap-5 md:grid-cols-2">
        <LockSection
          key={`zones-${inst.id}-${year.id}`}
          title={`Transport zones · ${inst.name}`}
          onUnlock={unlockAction.bind(null, "masters", "transport", inst.id, year.id)}
          onSave={saveTransportAction.bind(null, inst.id, year.id)}
          view={
            priced.length ? (
              <div className="overflow-x-auto">
                <table className={cardTable}>
                  <thead>
                    <tr>
                      <th className="text-left">Area</th>
                      <th className={cell}>Per month (AED)</th>
                      <th className={cell}>Per year (×10) (AED)</th>
                    </tr>
                  </thead>
                  <tbody>
                    {priced.map((a) => (
                      <tr key={a.id} className="border-t">
                        <td>{a.name}</td>
                        <td className={cell}>
                          <Money value={rateOf(a.id)!} bare />
                        </td>
                        <td className={cell}>
                          <Money value={rateOf(a.id)! * 10} bare />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="text-sm text-muted-foreground">No transport zones for this centre and year.</p>
            )
          }
          fields={
            <table className={`${cardTable} [&_tr:hover]:bg-transparent`}>
              <thead>
                <tr>
                  <th className="text-left">Area</th>
                  <th className={cell}>Per month</th>
                </tr>
              </thead>
              <tbody>
                {areas.map((a) => (
                  <tr key={a.id}>
                    <td>{a.name}</td>
                    <td className={cell}>
                      <input
                        name={`monthly.${a.id}`}
                        defaultValue={rateOf(a.id) ?? ""}
                        aria-label={`${a.name} per month`}
                        inputMode="numeric"
                        className={amountInput}
                      />
                    </td>
                  </tr>
                ))}
                <tr>
                  <td>
                    <input name="newArea.name" placeholder="+ Area" aria-label="New area" className={inputClass} />
                  </td>
                  <td className={cell}>
                    <input
                      name="newArea.monthly"
                      aria-label="New area per month"
                      inputMode="numeric"
                      className={amountInput}
                    />
                  </td>
                </tr>
              </tbody>
            </table>
          }
        />
        <section
          className="min-w-0 rounded-xl border border-status-ok/30 bg-status-ok-soft p-5"
          data-testid="sibling-example"
        >
          <h2 className="mb-4 text-base font-semibold">How the sibling discount works in your sheet</h2>
          <div className="overflow-x-auto rounded-lg border">
            <table className="w-full text-sm">
              <thead>
                <tr>
                  <th>Tuition</th>
                  <th className={cell}>Standard (AED)</th>
                  <th className={cell}>With sibling (AED)</th>
                </tr>
              </thead>
              <tbody>
                {SIBLING_EXAMPLE.map(([label, annual]) => (
                  <tr key={label} className="border-t">
                    <td>{label}</td>
                    <td className={cell}>
                      <Terms annual={annual} />
                    </td>
                    <td className={cell}>
                      <Terms annual={annual} sibling />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="mt-3 text-sm">
            {SIBLING_DISCOUNT.percent}% off each tuition term, applied after the re-registration rate. Books and uniform
            are unchanged (600 and 350 on your GRADE quote sheet). The officer discount uses exactly the same
            calculation.
          </p>
        </section>
      </div>
    </div>
  );
}
