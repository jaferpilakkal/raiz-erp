import { InstitutionName } from "@/components/ui/institution-name";
import { MetaList } from "@/components/ui/meta-list";
import { OpenList } from "@/components/ui/open-list";
import { Page } from "@/components/ui/page";
import { Field } from "@/components/ui/field";
import { filtersOn } from "@/components/ui/filter-bar";
import { Select } from "@/components/ui/select";
import { notFound } from "next/navigation";
import { ActionForm } from "@/components/ActionForm";
import { StudentFind } from "@/components/StudentFind";
import { ExportMenu } from "@/components/ui/export-menu";
import { sendRemindersAction } from "@/lib/actions/email";
import { requireUser } from "@/lib/auth";
import { visibleInstitutions } from "@/lib/auth/profile";
import { may } from "@/lib/authz";
import { today } from "@/lib/db/applications";
import { collectionList, earlierYears, type PaymentFilter } from "@/lib/db/collection";
import { parentAddresses } from "@/lib/db/email";
import { classChoices } from "@/lib/db/students";
import { pickYears } from "@/lib/db/years";
import { emailOn } from "@/lib/email/mailer";
import { amountLabel, monthName } from "@/lib/fees/terms";
import { formatClass, formatGrade, formatMoney, formatYear } from "@/lib/format";
import { parseCollectionFilters } from "@/lib/validators/collection";

const TABS: [PaymentFilter, string][] = [
  ["pending", "Pending"],
  ["paid", "Nothing due"],
  ["overpaid", "Overpaid"],
  ["all", "All"],
];

/** What an empty tab means, when no filter is the reason. */
const NONE = {
  pending: "Nobody owes a fee of this year that is due.",
  paid: "Every student owes something that is due.",
  overpaid: "Nobody has paid more than their fees.",
  all: "No students in this year yet.",
} as const;

/**
 * Fee collection › Students (F1): find box, filters as URL parameters, payment tabs with counts, the list, Export
 * (CSV, Excel, and the call list as a PDF). Without a payment filter it opens on Pending, "All" one tab away (the
 * owner, 9 Dec 2026; the tabs count under the other filters). On top, what earlier years still owe (Y11). With a Month the amount, Pending and Nothing due read what is owed up to that month (ADR-041).
 */
export default async function FeeCollectionPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const user = await requireUser();
  if (!may(user, "fee.read")) notFound();
  const { year, month, ...rest } = parseCollectionFilters(await searchParams);
  const years = await pickYears(user, "fee.read", { ...rest, year }, today());
  if (!years.names.length) notFound();
  const { yearIds } = years;
  const f = { ...rest, month: years.months.find((m) => m === month) }; // another year's month is not in this list
  const [institutions, classes] = await Promise.all([
    visibleInstitutions(user, "fee.read"),
    classChoices(user, yearIds, "fee.read"),
  ]);
  const grades = classes
    .filter((c) => c.value.startsWith("grade:"))
    .map((c) => ({ id: c.value.slice(6), name: c.label }));
  const gradeName = grades.find((g) => g.id === f.gradeId)?.name;
  const divisions = classes
    .filter((c) => c.value.startsWith("division:") && (!gradeName || c.label.startsWith(`${gradeName} \u00b7 `)))
    .map((c) => ({ id: c.value.slice(9), label: c.label }));
  const divisionId = divisions.some((d) => d.id === f.divisionId) ? f.divisionId : undefined;
  const [{ rows, all, counts }, earlier] = await Promise.all([
    collectionList(user, { ...f, divisionId, yearIds }, today()),
    earlierYears(user, { yearIds, institutionId: f.institutionId }, today()),
  ]);
  const payment = f.payment ?? "all";
  // the Pending tab can remind the parents by email (the owner, 8 Dec 2026): only while email is set up
  const reminding = payment === "pending" && emailOn();
  const addresses = reminding ? await parentAddresses(rows.map((r) => r.id)) : null;
  const inTab = new Set(rows);
  const multi = institutions.length > 1;
  const qs = (over: Record<string, string | undefined> = {}) => {
    const p = new URLSearchParams();
    const cur = {
      year: years.value,
      institution: f.institutionId,
      grade: f.gradeId,
      division: divisionId,
      payment: f.payment,
      term: f.term?.toString(),
      month: f.month,
      ...over,
    };
    for (const [k, v] of Object.entries(cur)) if (v) p.set(k, v);
    return p.toString();
  };

  return (
    <Page template="list" className="grid gap-4">
      <StudentFind
        actions={<ExportMenu href={`/api/fee-collection/export?${qs()}`} />}
        multi={multi}
        amountLabel={amountLabel(f.month)}
        applied={filtersOn([
          [
            "institution",
            f.institutionId && (institutions.find((i) => i.id === f.institutionId)?.name ?? "Institution"),
          ],
          ["grade", f.gradeId && gradeName && formatGrade(gradeName)],
          ["division", divisionId && formatClass(divisions.find((d) => d.id === divisionId)?.label ?? "")],
          ["term", f.term && `Term ${f.term}`],
          ["month", f.month && amountLabel(f.month)],
        ])}
        clearHref={`/fee-collection?${qs({ institution: undefined, grade: undefined, division: undefined, term: undefined, month: undefined })}`}
        none={NONE[payment]}
        filters={
          <>
            <Field label="Academic year">
              <Select key={years.value} className="w-auto" name="year" defaultValue={years.value}>
                {years.differ && <option value="">Current</option>}
                {years.names.map((y) => (
                  <option key={y} value={y}>
                    {formatYear(y, { ay: true })}
                  </option>
                ))}
              </Select>
            </Field>
            {multi && (
              <Field label="Institution">
                <Select className="w-auto" name="institution" defaultValue={f.institutionId ?? ""}>
                  <option value="">All institutions</option>
                  {institutions.map((i) => (
                    <option key={i.id} value={i.id}>
                      {i.name}
                    </option>
                  ))}
                </Select>
              </Field>
            )}
            <Field label="Grade">
              <Select className="w-auto" name="grade" defaultValue={f.gradeId ?? ""}>
                <option value="">All</option>
                {grades.map((g) => (
                  <option key={g.id} value={g.id}>
                    {formatGrade(g.name)}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Division">
              <Select className="w-auto" name="division" defaultValue={divisionId ?? ""}>
                <option value="">All</option>
                {divisions.map((d) => (
                  <option key={d.id} value={d.id}>
                    {formatClass(d.label)}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Term">
              <Select className="w-auto" name="term" defaultValue={f.term?.toString() ?? ""}>
                <option value="">All</option>
                {[1, 2, 3].map((t) => (
                  <option key={t} value={t}>
                    Term {t}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Month">
              <Select className="w-auto" name="month" defaultValue={f.month ?? ""}>
                <option value="">By term</option>
                {years.months.map((m) => (
                  <option key={m} value={m}>
                    To {monthName(0, m, true)}
                    {years.months.some((o) => o !== m && o.slice(5) === m.slice(5)) && ` ${m.slice(0, 4)}`}
                  </option>
                ))}
              </Select>
            </Field>
            {/* the tabs below carry the payment filter; a form field keeps it when another filter reloads the page */}
            <input type="hidden" name="payment" value={payment} />
          </>
        }
        tabs={TABS.map(([key, label]) => ({
          href: `/fee-collection?${qs({ payment: key })}`,
          label,
          count: counts[key],
          current: payment === key,
        }))}
        remind={
          reminding && (
            <ActionForm id="remind" action={sendRemindersAction} submit="Send fee reminder">
              {/* the list's own filters: the server works the amounts out again under them */}
              {Object.entries({
                year: years.value,
                institution: f.institutionId,
                grade: f.gradeId,
                division: divisionId,
                term: f.term?.toString(),
                month: f.month,
              }).map(([name, value]) => value && <input key={name} type="hidden" name={name} value={value} />)}
            </ActionForm>
          )
        }
        earlier={
          earlier.length > 0 && (
            <OpenList
              testId="earlier-years"
              action="Open that year"
              items={earlier.map((y) => ({
                what: (
                  <>
                    {y.students} {y.students === 1 ? "student still owes" : "students still owe"} for{" "}
                    <span className="whitespace-nowrap">{formatYear(y.yearLabel)}</span>
                  </>
                ),
                note: (
                  <MetaList>
                    {multi && <InstitutionName name={y.institutionName} />}
                    {formatMoney(y.amount)}
                  </MetaList>
                ),
                // that year's whole Pending tab, at its own institution: the figures of this line
                href: `/fee-collection?${new URLSearchParams({
                  year: y.yearLabel,
                  ...(multi && { institution: y.institutionId }),
                  payment: "pending",
                })}`,
              }))}
            />
          )
        }
        rows={all.map((r) => ({
          id: r.id,
          inTab: inTab.has(r),
          studentName: r.studentName,
          admissionNo: r.admissionNo,
          institutionName: r.institutionName,
          grade: r.divisionName ? `${r.gradeName} \u00b7 ${r.divisionName}` : r.gradeName,
          withdrawn: r.status === "withdrawn",
          terms: r.terms.map((t) => ({ state: t.state })),
          pending: r.pending,
          noEmail: addresses && inTab.has(r) ? !addresses.has(r.id) : undefined,
        }))}
      />
    </Page>
  );
}
