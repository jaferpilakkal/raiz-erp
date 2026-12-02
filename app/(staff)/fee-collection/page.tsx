import Link from "next/link";
import { notFound } from "next/navigation";
import { LinkPending } from "@/components/LinkPending";
import { TAB, TAB_ROW } from "@/components/NavTabs";
import { PickerForm } from "@/components/PickerForm";
import { StudentFind } from "@/components/StudentFind";
import { buttonVariants } from "@/components/ui/button";
import { requireUser } from "@/lib/auth";
import { visibleInstitutions } from "@/lib/auth/profile";
import { can } from "@/lib/authz";
import { today } from "@/lib/db/applications";
import { collectionList, type PaymentFilter } from "@/lib/db/collection";
import { academicYears, classChoices } from "@/lib/db/students";
import { formatClass, formatGrade, formatYear } from "@/lib/format";
import { parseCollectionFilters } from "@/lib/validators/collection";

const sel = "rounded-lg border px-3 py-1.5";
const TABS: [PaymentFilter, string][] = [
  ["pending", "Pending"],
  ["paid", "Fully paid"],
  ["overpaid", "Overpaid"],
  ["all", "All"],
];

/**
 * Fee collection › Students (F1): find box, filters as URL parameters, payment tabs with counts, the list, Export CSV.
 * Without a payment filter every student shows (the tabs count under the other filters).
 */
export default async function FeeCollectionPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const user = await requireUser();
  if (!can[user.role].has("fee.read")) notFound();
  const { year, ...f } = parseCollectionFilters(await searchParams);
  const years = await academicYears();
  const yearId = years.find((y) => y.id === year)?.id ?? years.find((y) => y.isCurrent)?.id ?? years[0]?.id;
  if (!yearId) notFound();
  const [institutions, classes] = await Promise.all([visibleInstitutions(user), classChoices(user, yearId)]);
  const grades = classes
    .filter((c) => c.value.startsWith("grade:"))
    .map((c) => ({ id: c.value.slice(6), name: c.label }));
  const gradeName = grades.find((g) => g.id === f.gradeId)?.name;
  const divisions = classes
    .filter((c) => c.value.startsWith("division:") && (!gradeName || c.label.startsWith(`${gradeName} · `)))
    .map((c) => ({ id: c.value.slice(9), label: c.label }));
  const divisionId = divisions.some((d) => d.id === f.divisionId) ? f.divisionId : undefined;
  const { rows, counts } = await collectionList(user, { ...f, divisionId, yearId }, today());
  const payment = f.payment ?? "all";
  const multi = institutions.length > 1;
  const qs = (over: Record<string, string | undefined> = {}) => {
    const p = new URLSearchParams();
    const cur = {
      year: yearId,
      institution: f.institutionId,
      grade: f.gradeId,
      division: divisionId,
      payment: f.payment,
      term: f.term?.toString(),
      ...over,
    };
    for (const [k, v] of Object.entries(cur)) if (v) p.set(k, v);
    return p.toString();
  };

  return (
    <section className="grid gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-sm font-medium text-muted-foreground">Fee collection</p>
          <h1 className="text-2xl font-semibold sm:text-[1.625rem]">Students</h1>
        </div>
        <a
          href={`/api/fee-collection/export?${qs()}`}
          className={buttonVariants({ variant: "secondary" })}
          data-testid="export"
        >
          Export CSV
        </a>
      </div>
      <PickerForm className="flex flex-wrap gap-2" role="search">
        <select name="year" defaultValue={yearId} aria-label="Academic year" className={sel}>
          {years.map((y) => (
            <option key={y.id} value={y.id}>
              {formatYear(y.label, { ay: true })}
            </option>
          ))}
        </select>
        {multi && (
          <select name="institution" defaultValue={f.institutionId ?? ""} aria-label="Institution" className={sel}>
            <option value="">Institution · all mine</option>
            {institutions.map((i) => (
              <option key={i.id} value={i.id}>
                {i.name}
              </option>
            ))}
          </select>
        )}
        <select name="grade" defaultValue={f.gradeId ?? ""} aria-label="Grade" className={sel}>
          <option value="">Grade · all</option>
          {grades.map((g) => (
            <option key={g.id} value={g.id}>
              {formatGrade(g.name)}
            </option>
          ))}
        </select>
        <select name="division" defaultValue={divisionId ?? ""} aria-label="Division" className={sel}>
          <option value="">Division · all</option>
          {divisions.map((d) => (
            <option key={d.id} value={d.id}>
              {formatClass(d.label)}
            </option>
          ))}
        </select>
        <select name="payment" defaultValue={payment} aria-label="Payment" className={sel}>
          <option value="all">Payment · all</option>
          <option value="pending">Pending</option>
          <option value="paid">Fully paid</option>
          <option value="overpaid">Overpaid</option>
        </select>
        <select name="term" defaultValue={f.term?.toString() ?? ""} aria-label="Term" className={sel}>
          <option value="">Term · all</option>
          {[1, 2, 3].map((t) => (
            <option key={t} value={t}>
              Term {t}
            </option>
          ))}
        </select>
      </PickerForm>

      <nav aria-label="Payment" className={TAB_ROW}>
        {TABS.map(([key, label]) => (
          <Link
            prefetch={false}
            key={key}
            href={`/fee-collection?${qs({ payment: key })}`}
            aria-current={payment === key ? "page" : undefined}
            className={TAB}
          >
            {label} · {counts[key]}
            <LinkPending />
          </Link>
        ))}
      </nav>

      <StudentFind
        multi={multi}
        rows={rows.map((r) => ({
          id: r.id,
          studentName: r.studentName,
          admissionNo: r.admissionNo,
          institutionName: r.institutionName,
          grade: r.divisionName ? `${r.gradeName} · ${r.divisionName}` : r.gradeName,
          withdrawn: r.status === "withdrawn",
          terms: r.terms.map((t) => ({ state: t.state })),
          pending: r.pending,
        }))}
      />
    </section>
  );
}
