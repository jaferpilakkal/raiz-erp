import { Page } from "@/components/ui/page";
import { PageHeader } from "@/components/ui/page-header";
import { and, asc, eq, inArray, sql } from "drizzle-orm";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Fragment, type ReactNode } from "react";
import { CopyFees } from "@/components/CopyFees";
import { AddRow } from "@/components/AddRow";
import { Table } from "@/components/ui/table";
import { PickerForm } from "@/components/PickerForm";
import { LockSection } from "@/components/LockSection";
import { Empty } from "@/components/ui/empty";
import { Money } from "@/components/ui/money";
import { DescriptionList } from "@/components/ui/description-list";
import { Help, Hint } from "@/components/ui/help";
import { ScopeBar } from "@/components/ui/scope-bar";
import { EmptyState } from "@/components/ui/empty-state";
import { MonthTicks, NewFeeTypeFields, TermField } from "@/components/FeeTiming";
import { InUse, Named } from "@/components/NameFields";
import { copyFeesAction, saveFeeTableAction, saveFeeTypesAction, saveTransportAction } from "@/lib/actions/masters";
import { unlockAction } from "@/lib/actions/unlock";
import { requireUser } from "@/lib/auth";
import { institutionsFor, may } from "@/lib/authz";
import { notFound } from "next/navigation";
import { today } from "@/lib/db/applications";
import { db } from "@/lib/db/client";
import { yearsOf } from "@/lib/db/years";
import { area, feeType, feeTypeAmount, grade, institution, program, transportRate, tuitionRate } from "@/lib/db/schema";
import { SIBLING_DISCOUNT, tuitionBreakdown } from "@/lib/fees";
import { billedMonths, bitsOf, chargedLabel, type FeeYear } from "@/lib/fees/terms";
import { formatAdmissionType, formatGrade, formatYear } from "@/lib/format";
import { openingYear } from "@/lib/years";
import { ScrollBox } from "@/components/ui/scroll-box";

/** How a fee type is charged: "Monthly, Sep–Mar", "One-time, Term 2" (ADR-038). */
const charged = (t: typeof feeType.$inferSelect, year: FeeYear) =>
  chargedLabel({ basis: t.chargeBasis, months: t.monthMask, term: t.term ?? undefined }, year);
const APPLIES = {
  new_admissions: "New admissions only",
  all_in_grade: "All students in the grade",
  selected: "Selected students",
} as const;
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

/** Screen 11: every fee belongs to one institution and one of its academic years; `year` is the year's name. */
export default async function FeesPage({ searchParams }: { searchParams: Promise<{ inst?: string; year?: string }> }) {
  const params = await searchParams;
  const user = await requireUser();
  if (!may(user, "institution.settings")) notFound();
  const mine = institutionsFor(user, "institution.settings"); // null: all (a Super Admin)
  const insts = await db()
    .select()
    .from(institution)
    .where(mine ? inArray(institution.id, [...mine]) : undefined)
    .orderBy(asc(institution.name));
  const inst = insts.find((i) => i.id === params.inst) ?? insts[0];
  if (!inst) return <p className="text-muted-foreground">Add an institution first.</p>;
  const years = await yearsOf([inst.id]);
  const year = years.find((y) => y.label === params.year) ?? openingYear(years, today());
  const pickers = (
    <PickerForm data-testid="pickers">
      <ScopeBar label="Scope">
        <Field label="Institution">
          <Select name="inst" defaultValue={inst.id} className="w-auto">
            {insts.map((i) => (
              <option key={i.id} value={i.id}>
                {i.name}
              </option>
            ))}
          </Select>
        </Field>
        {year && (
          <Field label="Academic year">
            <Select key={year.id} name="year" defaultValue={year.label} className="w-auto">
              {years.map((y) => (
                <option key={y.id} value={y.label}>
                  {formatYear(y.label, { ay: true })}
                </option>
              ))}
            </Select>
          </Field>
        )}
      </ScopeBar>
    </PickerForm>
  );
  if (!year)
    return (
      <Page template="settings" className="flex flex-col gap-5">
        <PageHeader title="Fee structure" />
        {pickers}
        <EmptyState>{inst.name} has no academic year yet. Add one in Masters.</EmptyState>
      </Page>
    );
  const scope = (t: typeof feeType | typeof tuitionRate | typeof transportRate) =>
    and(eq(t.institutionId, inst.id), eq(t.academicYearId, year.id));

  const [grades, types, tuition, areas, rates] = await Promise.all([
    db()
      .select({ id: grade.id, name: grade.name, on: sql<boolean>`${grade.isActive} and ${program.isActive}` })
      .from(grade)
      .innerJoin(program, eq(program.id, grade.programId))
      .where(eq(grade.institutionId, inst.id))
      .orderBy(asc(program.name), asc(grade.sequence)),
    db().select().from(feeType).where(scope(feeType)).orderBy(asc(feeType.sortOrder)),
    db().select().from(tuitionRate).where(scope(tuitionRate)),
    db().select().from(area).where(eq(area.institutionId, inst.id)).orderBy(asc(area.name)),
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

  // the fee table's columns: a fee type each, then tuition for a new admission and for a re-registration
  const feeColumns = (
    fee: (typeId: string, g: (typeof grades)[number]) => ReactNode,
    tuitionCell: (k: "annualNew" | "annualRereg", g: (typeof grades)[number]) => ReactNode,
  ) => [
    ...types.map((t) => ({
      key: t.id,
      header: t.name,
      sub: (
        <>
          {t.appliesTo === "new_admissions" ? "new only" : charged(t, year).toLowerCase()}
          {t.appliesTo === "selected" && ", selected"}
          {!t.isActive && ", not in use"}
        </>
      ),
      phone: "tile" as const,
      type: "numeric" as const,
      cell: (g: (typeof grades)[number]) => fee(t.id, g),
    })),
    ...(["annualNew", "annualRereg"] as const).map((k) => ({
      key: k,
      header: "Tuition",
      sub: k === "annualNew" ? "new" : "re-registration",
      phone: "pair" as const,
      type: "numeric" as const,
      cell: (g: (typeof grades)[number]) => tuitionCell(k, g),
    })),
  ];
  // what a dash in the fee table means, said once beside the unit
  const unitCaption = (
    <span className="inline-flex items-center gap-2">
      AED per grade
      <Hint label="the dashes">
        A dash: the fee does not apply to that grade. Leave a box empty for a dash. Whole dirhams only.
      </Hint>
    </span>
  );
  const billed = bitsOf(billedMonths(year.termMonths)).length;
  const rules: [string, string][] = [
    [
      "Year",
      `Its billed months, set in Masters, Academic years. This year ${billed}: ${year.termMonths
        .map((m, t) => `Term ${t + 1} = ${bitsOf(m).length}`)
        .join(", ")}. A term starts on its first billed month; the months between terms count to the next`,
    ],
    ["Terms", "30%, 40% and 30% of tuition. Terms 1 and 2 round to whole dirhams; Term 3 takes the remainder"],
    ["Registration", "New admissions only; 0 for re-registration"],
    ["Discounts", "Tuition only. Every other fee is always the standard amount"],
    [
      "Sibling",
      "10%, when a sibling who joined Raiz earlier has a place at any Raiz institution in the same school year; age is not checked; officer verifies",
    ],
    ["Officer discount", "Percent added to the sibling percent, then flat amount off tuition, split 30/40/30"],
    ["Monthly fees", "Transport × the year's billed months; a monthly fee type × the months set on it"],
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
                <Table
                  label="How the sibling discount works"
                  rows={[...SIBLING_EXAMPLE]}
                  rowId={([label]) => label}
                  empty={null}
                  columns={[
                    { key: "tuition", header: "Tuition", cell: ([label]) => label },
                    {
                      key: "standard",
                      header: "Standard (AED)",
                      type: "numeric",
                      cell: ([, annual]) => <Terms annual={annual} />,
                    },
                    {
                      key: "sibling",
                      header: "With sibling (AED)",
                      type: "numeric",
                      cell: ([, annual]) => <Terms annual={annual} sibling />,
                    },
                  ]}
                />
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
      <div className="flex flex-wrap items-end gap-x-6 gap-y-3">{pickers}</div>
      {insts.length > 1 && (
        <CopyFees
          action={copyFeesAction.bind(null, inst.id, year.id)}
          from={insts.filter((i) => i.id !== inst.id).map((i) => ({ id: i.id, name: i.name }))}
          into={inst.name}
          year={formatYear(year.label, { ay: true })}
        />
      )}

      <LockSection
        key={`fees-${inst.id}-${year.id}`}
        title="Fees by grade"
        fold
        summary={grades.length === 1 ? "1 grade" : `${grades.length} grades`}
        onUnlock={unlockAction.bind(null, "masters", "fees", inst.id, year.id)}
        onSave={saveFeeTableAction.bind(null, inst.id, year.id)}
        view={
          <ScrollBox className="overflow-x-auto">
            <Table
              label="AED per grade"
              testId="fee-table"
              caption={unitCaption}
              phone="cards"
              tiles={types.length ? "Show every fee" : undefined}
              rows={grades}
              rowId={(g) => g.id}
              empty={null}
              columns={[
                {
                  key: "grade",
                  header: "Grade",
                  cell: (g) => (
                    <>
                      <span className="font-semibold whitespace-nowrap">
                        <Named name={formatGrade(g.name)} on={g.on} />
                      </span>
                      {/* a phone leaves out what is empty, so a grade without a price says so */}
                      {!tuitionOf(g.id) && types.every((t) => amountOf(t.id, g.id) === undefined) && (
                        <span className="block text-sm font-normal text-muted-foreground md:hidden">
                          Nothing entered
                        </span>
                      )}
                    </>
                  ),
                },
                ...feeColumns(
                  (typeId, g) => {
                    const a = amountOf(typeId, g.id);
                    return a === undefined ? <Empty /> : <Money value={a} bare />;
                  },
                  (k, g) => {
                    const t = tuitionOf(g.id);
                    return t ? <Money value={t[k]} bare /> : <Empty />;
                  },
                ),
              ]}
            />
          </ScrollBox>
        }
        fields={
          <ScrollBox className="overflow-x-auto">
            <Table
              label="AED per grade"
              caption={unitCaption}
              rows={grades}
              rowId={(g) => g.id}
              empty={null}
              columns={[
                {
                  key: "grade",
                  header: "Grade",
                  cell: (g) => (
                    <span className="font-semibold whitespace-nowrap">
                      <Named name={formatGrade(g.name)} on={g.on} />
                    </span>
                  ),
                },
                ...feeColumns(
                  (typeId, g) => {
                    const ft = types.find((x) => x.id === typeId)!;
                    return (
                      <Input
                        name={`amount.${ft.id}.${g.id}`}
                        defaultValue={amountOf(ft.id, g.id) ?? ""}
                        aria-label={`${ft.name} ${formatGrade(g.name)}`}
                        inputMode="numeric"
                        size="sm"
                        className="w-20 text-right"
                      />
                    );
                  },
                  (k, g) => (
                    <Input
                      name={`tuition.${g.id}.${k}`}
                      defaultValue={tuitionOf(g.id)?.[k] ?? ""}
                      aria-label={`Tuition ${formatAdmissionType(k === "annualNew" ? "new" : "re_registration")} ${formatGrade(g.name)}`}
                      inputMode="numeric"
                      size="sm"
                      className="w-20 text-right"
                    />
                  ),
                ),
              ]}
            />
          </ScrollBox>
        }
      />

      <LockSection
        key={`types-${inst.id}-${year.id}`}
        title="Fee types"
        fold
        summary={[...types.map((t) => t.name), "Tuition", "Transportation"].join(", ")}
        onUnlock={unlockAction.bind(null, "masters", "fee_type", inst.id, year.id)}
        onSave={saveFeeTypesAction.bind(null, inst.id, year.id)}
        view={
          <Table
            label="Fee types"
            phone="list"
            rows={[
              ...types.map((t) => ({
                id: t.id,
                name: <Named name={t.name} on={t.isActive} />,
                charged: charged(t, year),
                applies: <>{APPLIES[t.appliesTo]}</>,
              })),
              {
                id: "tuition",
                name: "Tuition",
                charged: "3 terms",
                applies: (
                  <span className="inline-flex items-center gap-2">
                    All students
                    <Hint label="tuition">Discounts apply to tuition only.</Hint>
                  </span>
                ),
              },
              {
                id: "transportation",
                name: "Transportation",
                charged: chargedLabel({ basis: "monthly" }, year),
                applies: <>Students who opt in</>,
              },
            ]}
            rowId={(r) => r.id}
            empty={null}
            columns={[
              {
                key: "name",
                header: "Fee type",
                cell: (r) => <span className="font-semibold wrap-normal">{r.name}</span>,
              },
              { key: "charged", header: "Charged", phone: "line", cell: (r) => r.charged },
              { key: "applies", header: "Applies to", phone: "line", cell: (r) => r.applies },
            ]}
          />
        }
        fields={
          <div className="grid gap-6">
            {types.length > 0 && (
              <Table
                label="Fee types"
                rows={types}
                rowId={(t) => t.id}
                empty={null}
                columns={[
                  {
                    key: "name",
                    header: "Fee type",
                    cell: (t) => <span className="font-semibold wrap-normal">{t.name}</span>,
                  },
                  {
                    key: "charged",
                    header: "Charged",
                    // the months or term reach forms not yet approved; approved students keep theirs (ADR-038)
                    cell: (t) =>
                      t.chargeBasis === "monthly" ? (
                        <MonthTicks
                          year={year}
                          name={`timing.${t.id}.months`}
                          defaultMask={t.monthMask}
                          label={<span className="sr-only">{`${t.name} months`}</span>}
                        />
                      ) : (
                        <TermField
                          name={`timing.${t.id}.term`}
                          defaultValue={t.term ?? 1}
                          label={<span className="sr-only">{`${t.name} term`}</span>}
                        />
                      ),
                  },
                  { key: "applies", header: "Applies to", cell: (t) => APPLIES[t.appliesTo] },
                  // switching a fee type off or on is the super admin's (stage 5, decision 9); the others see its tag
                  ...(may(user, "masters.manage")
                    ? [
                        {
                          key: "active",
                          header: "In use",
                          cell: (t: (typeof types)[number]) => (
                            <InUse name={`on.${t.id}`} defaultChecked={t.isActive} aria-label={`${t.name} in use`} />
                          ),
                        },
                      ]
                    : []),
                ]}
              />
            )}
            <NewFeeTypeFields year={year} grades={grades.filter((g) => g.on)} />
          </div>
        }
      />

      <LockSection
        key={`zones-${inst.id}-${year.id}`}
        title="Transport zones"
        fold
        summary={priced.length === 1 ? "1 area" : `${priced.length} areas`}
        onUnlock={unlockAction.bind(null, "masters", "transport", inst.id, year.id)}
        onSave={saveTransportAction.bind(null, inst.id, year.id)}
        view={
          priced.length ? (
            <Table
              label="Transport zones"
              rows={priced}
              rowId={(a) => a.id}
              empty={null}
              columns={[
                { key: "area", header: "Area", cell: (a) => <Named name={a.name} on={a.isActive} /> },
                { key: "month", header: "Per month", type: "money", cell: (a) => rateOf(a.id)! },
                {
                  key: "year",
                  header: `Per year (× ${billed} billed months, AED)`,
                  type: "numeric",
                  cell: (a) => <Money value={rateOf(a.id)! * billed} bare />,
                },
              ]}
            />
          ) : (
            <EmptyState>No transport zones for this institution and year.</EmptyState>
          )
        }
        fields={
          <Table
            label="Transport zones"
            rows={areas}
            rowId={(a) => a.id}
            empty={null}
            columns={[
              { key: "area", header: "Area", cell: (a) => <Named name={a.name} on={a.isActive} /> },
              {
                key: "month",
                header: "Per month (AED)",
                type: "numeric",
                cell: (a) => (
                  <Input
                    name={`monthly.${a.id}`}
                    defaultValue={rateOf(a.id) ?? ""}
                    aria-label={`${a.name} per month`}
                    inputMode="numeric"
                    size="sm"
                    className="w-20 text-right"
                  />
                ),
              },
            ]}
            after={
              <AddRow
                label="Add area"
                colSpan={2}
                cells={
                  <>
                    <td>
                      <Input size="sm" name="newArea.name" aria-label="New area" />
                    </td>
                    <td className="text-right">
                      <Input
                        name="newArea.monthly"
                        aria-label="New area per month"
                        inputMode="numeric"
                        size="sm"
                        className="w-20 text-right"
                      />
                    </td>
                  </>
                }
              />
            }
          />
        }
      />
    </Page>
  );
}
