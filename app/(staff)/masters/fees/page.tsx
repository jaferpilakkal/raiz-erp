import { Page } from "@/components/ui/page";
import { PageHeader } from "@/components/ui/page-header";
import { and, asc, eq, inArray } from "drizzle-orm";
import { Radio } from "@/components/ui/radio";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Fragment } from "react";
import { ActionForm } from "@/components/ActionForm";
import { AddRow } from "@/components/AddRow";
import { cardTable } from "@/components/Card";
import { PickerForm } from "@/components/PickerForm";
import { LockSection } from "@/components/LockSection";
import { Empty } from "@/components/ui/empty";
import { Money } from "@/components/ui/money";
import { DescriptionList } from "@/components/ui/description-list";
import { Help, Hint } from "@/components/ui/help";
import { ScopeBar } from "@/components/ui/scope-bar";
import { EmptyState } from "@/components/ui/empty-state";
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

const CHARGED = { one_time: "One-time", monthly: "Monthly (10 months)" } as const;
const APPLIES = {
  new_admissions: "New admissions only",
  all_in_grade: "All students in the grade",
  selected: "Selected students",
} as const;
const cell = "text-right";
const sub = "text-xs font-normal text-muted-foreground";
const unit = "pb-2 text-left text-xs font-normal text-muted-foreground";
// the fee table has many columns: a little less room per cell, and the grade column stays on one line
const wide = `${cardTable} [&_td]:px-2 [&_th]:px-2 [&_td:first-child]:whitespace-nowrap [&_td:first-child]:font-medium`;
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
            {i > 0 && ", "}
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

  const header = (
    <tr>
      <th className="text-left">Grade</th>
      {types.map((t) => (
        <th key={t.id} className={cell}>
          {t.name}
          <br />
          <span className={sub}>
            {t.appliesTo === "new_admissions" ? "new only" : CHARGED[t.chargeBasis].toLowerCase()}
            {t.appliesTo === "selected" && ", selected"}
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
  // what a dash in the fee table means, said once beside the unit
  const unitCaption = (
    <caption className={unit}>
      <span className="inline-flex items-center gap-2">
        AED per grade
        <Hint label="the dashes">
          A dash: the fee does not apply to that grade. Leave a box empty for a dash. Whole dirhams only.
        </Hint>
      </span>
    </caption>
  );
  const rules: [string, string][] = [
    ["Year", "10 billable months: Term 1 = 3, Term 2 = 4, Term 3 = 3"],
    ["Terms", "30%, 40% and 30% of tuition. Terms 1 and 2 round to whole dirhams; Term 3 takes the remainder"],
    ["Registration", "New admissions only; 0 for re-registration"],
    ["Discounts", "Tuition only. Every other fee is always the standard amount"],
    [
      "Sibling",
      "10%, when a sibling who joined Raiz earlier is active at any Raiz institution; age is not checked; officer verifies",
    ],
    ["Officer discount", "Percent added to the sibling percent, then flat amount off tuition, split 30/40/30"],
    ["Monthly fees", "10 months: transport and monthly fee types"],
    ["Rounding", "Whole dirhams everywhere, no fils"],
    [
      "Changes",
      "Apply to forms not yet approved, except lines an officer has changed for that student. Approved students keep their fee and letter",
    ],
  ];

  return (
    <Page template="settings" className="flex flex-col gap-5">
      <PageHeader
        title="Fee structure"
        actions={
          <Help label="fee rules and the sibling discount" wide>
            <div className="flex max-h-[70vh] flex-col gap-4 overflow-y-auto">
              <section className="flex flex-col gap-2">
                <h3 className="font-semibold">Fee rules</h3>
                <DescriptionList items={rules.map(([label, value]) => ({ label, value }))} />
              </section>
              <section className="flex flex-col gap-2" data-testid="sibling-example">
                <h3 className="font-semibold">How the sibling discount works</h3>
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
                <p>
                  {SIBLING_DISCOUNT.percent}% off each tuition term, applied after the re-registration rate. Books and
                  uniform are unchanged (600 and 350 on the GRADE quotation). The officer discount uses exactly the same
                  calculation.
                </p>
              </section>
            </div>
          </Help>
        }
      />
      <div className="flex flex-wrap items-end gap-x-6 gap-y-3">
        <PickerForm data-testid="pickers">
          <ScopeBar label="Scope">
            <label className="flex items-center gap-2 text-sm font-medium">
              Institution
              <Select name="inst" defaultValue={inst.id} className="w-auto">
                {insts.map((i) => (
                  <option key={i.id} value={i.id}>
                    {i.name}
                  </option>
                ))}
              </Select>
            </label>
            <label className="flex items-center gap-2 text-sm font-medium">
              Academic year
              <Select name="year" defaultValue={year.id} className="w-auto">
                {years.map((y) => (
                  <option key={y.id} value={y.id}>
                    {formatYear(y.label, { ay: true })}
                  </option>
                ))}
              </Select>
            </label>
          </ScopeBar>
        </PickerForm>
        {insts.length > 1 && (
          <div className="ml-auto">
            <ActionForm action={copyFeesAction.bind(null, inst.id, year.id)} submit="Copy">
              <label className="flex items-center gap-2 text-sm font-medium">
                Copy fees from
                <Select name="fromInstitutionId" className="w-auto">
                  {insts
                    .filter((i) => i.id !== inst.id)
                    .map((i) => (
                      <option key={i.id} value={i.id}>
                        {i.name}
                      </option>
                    ))}
                </Select>
              </label>
            </ActionForm>
          </div>
        )}
      </div>

      <LockSection
        key={`fees-${inst.id}-${year.id}`}
        title="Fees by grade"
        onUnlock={unlockAction.bind(null, "masters", "fees", inst.id, year.id)}
        onSave={saveFeeTableAction.bind(null, inst.id, year.id)}
        view={
          <div className="overflow-x-auto">
            <table className={wide} data-testid="fee-table" aria-label="AED per grade">
              {unitCaption}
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
          </div>
        }
        fields={
          <div className="overflow-x-auto">
            <table className={`${wide} [&_tr:hover]:bg-transparent`} aria-label="AED per grade">
              {unitCaption}
              <thead>{header}</thead>
              <tbody>
                {grades.map((g) => (
                  <tr key={g.id}>
                    <td>{formatGrade(g.name)}</td>
                    {types.map((ft) => (
                      <td key={ft.id} className={cell}>
                        <Input
                          name={`amount.${ft.id}.${g.id}`}
                          defaultValue={amountOf(ft.id, g.id) ?? ""}
                          aria-label={`${ft.name} ${formatGrade(g.name)}`}
                          inputMode="numeric"
                          className="w-20 text-right"
                        />
                      </td>
                    ))}
                    {(["annualNew", "annualRereg"] as const).map((k) => (
                      <td key={k} className={cell}>
                        <Input
                          name={`tuition.${g.id}.${k}`}
                          defaultValue={tuitionOf(g.id)?.[k] ?? ""}
                          aria-label={`Tuition ${formatAdmissionType(k === "annualNew" ? "new" : "re_registration")} ${formatGrade(g.name)}`}
                          inputMode="numeric"
                          className="w-20 text-right"
                        />
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        }
      />

      <LockSection
        key={`types-${inst.id}-${year.id}`}
        title="Fee types"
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
                <td>
                  <span className="inline-flex items-center gap-2">
                    All students
                    <Hint label="tuition">Discounts apply to tuition only.</Hint>
                  </span>
                </td>
              </tr>
              <tr className="border-t">
                <td className="font-medium">Transportation</td>
                <td>{CHARGED.monthly}</td>
                <td>Students who opt in</td>
              </tr>
            </tbody>
          </table>
        }
        fields={
          <div className="grid max-w-md gap-4">
            <h3 className="font-semibold">New fee type</h3>
            <Field label="Name" required>
              <Input name="name" placeholder="e.g. Lab fee" required />
            </Field>
            <fieldset className="text-sm">
              <legend className="mb-1 font-medium">Charged</legend>
              <Radio className="mr-5" label="One-time" name="chargeBasis" value="one_time" defaultChecked />
              <Radio className="mr-5" label="Monthly (10 months)" name="chargeBasis" value="monthly" />
            </fieldset>
            <fieldset className="text-sm" aria-label="Applies to">
              <legend className="mb-1 flex items-center gap-2 font-medium">
                Applies to
                <Hint label="who pays a fee type">
                  A fee for selected students is added to a student&apos;s fees by the officer. A new fee type shows as
                  a new column in the fee table: enter an amount for each grade it applies to.
                </Hint>
              </legend>
              <Radio
                className="mr-5"
                label="All students in the grade"
                name="appliesTo"
                value="all_in_grade"
                defaultChecked
              />
              <Radio className="mr-5" label="Selected students only" name="appliesTo" value="selected" />
            </fieldset>
          </div>
        }
      />

      <LockSection
        key={`zones-${inst.id}-${year.id}`}
        title="Transport zones"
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
                    <th className={cell}>Per year (10 months, AED)</th>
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
            <EmptyState>No transport zones for this centre and year.</EmptyState>
          )
        }
        fields={
          <table className={`${cardTable} [&_tr:hover]:bg-transparent`}>
            <thead>
              <tr>
                <th className="text-left">Area</th>
                <th className={cell}>Per month (AED)</th>
              </tr>
            </thead>
            <tbody>
              {areas.map((a) => (
                <tr key={a.id}>
                  <td>{a.name}</td>
                  <td className={cell}>
                    <Input
                      name={`monthly.${a.id}`}
                      defaultValue={rateOf(a.id) ?? ""}
                      aria-label={`${a.name} per month`}
                      inputMode="numeric"
                      className="w-20 text-right"
                    />
                  </td>
                </tr>
              ))}
              <AddRow
                label="Add area"
                colSpan={2}
                cells={
                  <>
                    <td>
                      <Input name="newArea.name" aria-label="New area" />
                    </td>
                    <td className={cell}>
                      <Input
                        name="newArea.monthly"
                        aria-label="New area per month"
                        inputMode="numeric"
                        className="w-20 text-right"
                      />
                    </td>
                  </>
                }
              />
            </tbody>
          </table>
        }
      />
    </Page>
  );
}
