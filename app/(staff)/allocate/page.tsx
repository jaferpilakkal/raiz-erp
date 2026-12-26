import { MetaList } from "@/components/ui/meta-list";
import { Page } from "@/components/ui/page";
import { PageHeader } from "@/components/ui/page-header";
import Link from "next/link";
import { Select } from "@/components/ui/select";
import { Field } from "@/components/ui/field";
import { FilterBar, filtersOn } from "@/components/ui/filter-bar";
import { ReloadOnChange } from "@/components/ReloadOnChange";
import { Input } from "@/components/ui/input";
import { inArray } from "drizzle-orm";
import { db } from "@/lib/db/client";
import { enrolment } from "@/lib/db/schema";
import { notFound } from "next/navigation";
import { AllocateAction } from "@/components/AllocateAction";
import { BulkAllocate } from "@/components/BulkAllocate";
import { Dialog } from "@/components/Dialog";
import { LinkPending } from "@/components/LinkPending";
import { PrintButton } from "@/components/PrintButton";
import { Alert } from "@/components/ui/alert";
import { buttonVariants } from "@/components/ui/button";
import { EmptyList } from "@/components/ui/empty-state";
import { ROW_LINK, Table } from "@/components/ui/table";
import { allocateOneAction } from "@/lib/actions/divisions";
import { requireUser } from "@/lib/auth";
import { authorize, may } from "@/lib/authz";
import { allocatedStudent, allocationQueue } from "@/lib/db/divisions";
import { formatAdmissionType, formatGrade, formatSeats, formatYear, formatYears, isFull } from "@/lib/format";
import { ScrollBox } from "@/components/ui/scroll-box";
import { InstitutionName } from "@/components/ui/institution-name";

/**
 * Every approved student waiting for a division, across grades, each allocated from its own row (owner, 23 Nov 2026).
 * Allocating is screen 8's Allocate for one student: Enrolled, ID and OT cards; the row then leaves the list, and the
 * "Allocated" dialog (`?allocated=<enrolment>`, owner 24 Nov 2026) confirms it with that student's cards to print.
 */
export default async function AllocatePage({
  searchParams,
}: {
  searchParams: Promise<{ allocated?: string; grade?: string; q?: string; year?: string }>;
}) {
  const user = await requireUser();
  if (!may(user, "enrolment.allocate")) notFound();
  const sp = await searchParams;
  const { allocated } = sp;
  const [{ institutions, years, year, rows: queue }, done] = await Promise.all([
    allocationQueue(user, { year: typeof sp.year === "string" ? sp.year : undefined }),
    typeof allocated === "string" ? allocatedStudent(user, allocated) : null,
  ]);
  // a year picked stays in the page's links; it is the list's scope, not one of the filters applied
  const picked = typeof sp.year === "string" && sp.year === year.value ? year.value : "";
  const here = picked ? `/allocate?${new URLSearchParams({ year: picked })}` : "/allocate";
  // the filter narrows the rows already loaded: Grade and Find by name (a GET form, like the other lists)
  const gradeNames = [...new Set(queue.map((r) => r.grade))];
  const gradeFilter = typeof sp.grade === "string" && gradeNames.includes(sp.grade) ? sp.grade : "";
  const find = typeof sp.q === "string" ? sp.q.trim() : "";
  const rows = queue.filter(
    (r) => (!gradeFilter || r.grade === gradeFilter) && (!find || r.name.toLowerCase().includes(find.toLowerCase())),
  );
  // a name opens its application for those who may review it (the coordinator may not: plain text for them)
  const linkable = queue.filter((r) => authorize(user, "application.review", { institutionId: r.institutionId }).ok);
  const appOf = new Map<string, string>();
  if (linkable.length) {
    const links = await db()
      .select({ id: enrolment.id, applicationId: enrolment.applicationId })
      .from(enrolment)
      .where(
        inArray(
          enrolment.id,
          linkable.map((r) => r.id),
        ),
      );
    for (const l of links) if (l.applicationId) appOf.set(l.id, l.applicationId);
  }
  const applied = filtersOn([
    ["grade", gradeFilter && formatGrade(gradeFilter)],
    ["q", find && `Name: ${find}`],
  ]);
  type Row = (typeof rows)[number];
  // 13e.4: with one grade chosen and that grade having a division, the rows get ticks and the Divisions bulk bar
  const bulkGrade = gradeFilter && rows.length && rows.every((r) => r.gradeId === rows[0]!.gradeId) ? rows[0]! : null;
  const bulkDivisions = bulkGrade?.divisions ?? [];
  const bulkOn = bulkGrade !== null && bulkDivisions.length > 0;
  const multi = institutions.length > 1;
  const nameOf = (id: string) => institutions.find((i) => i.id === id)?.name ?? "";

  return (
    <Page template="list" className="grid gap-4">
      <PageHeader
        title="Allocation"
        count={rows.length}
        meta={years.length > 0 && <MetaList>{formatYears(years, { ay: true })}</MetaList>}
      />
      <ReloadOnChange>
        <FilterBar
          label="Filter allocation"
          applied={applied}
          clearHref={applied.length ? here : undefined}
          align="end"
          search={
            <Field label="Find by name" className="min-w-0 flex-[1_1_14rem]">
              <Input name="q" type="search" defaultValue={find} placeholder="Student name" />
            </Field>
          }
        >
          {year.names.length > 0 && (
            <Field label="School year">
              <Select className="w-auto" name="year" defaultValue={year.value}>
                {year.differ && <option value="">Current</option>}
                {year.names.map((y) => (
                  <option key={y} value={y}>
                    {formatYear(y)}
                  </option>
                ))}
              </Select>
            </Field>
          )}
          <Field label="Grade" className="w-44">
            <Select name="grade" defaultValue={gradeFilter}>
              <option value="">All grades</option>
              {gradeNames.map((g) => (
                <option key={g} value={g}>
                  {formatGrade(g)}
                </option>
              ))}
            </Select>
          </Field>
        </FilterBar>
      </ReloadOnChange>
      {!gradeFilter && rows.length > 0 && (
        <p className="text-sm text-muted-foreground">Choose a grade to allocate several at once</p>
      )}
      <ScrollBox data-testid="allocate" className="min-w-0 overflow-x-auto xl:overflow-visible">
        <Table
          showCount
          label="Approved students waiting for a division"
          rows={rows}
          rowId={(r) => r.id}
          person={(r) => r.name}
          rowLabel={(r) => r.name}
          select={
            bulkOn
              ? { form: "allocate-many", name: (r) => `enrolment.${r.id}`, allLabel: "Select every student listed" }
              : undefined
          }
          bulk={
            bulkOn ? (
              <BulkAllocate
                id="allocate-many"
                institutionId={bulkGrade.institutionId}
                gradeId={bulkGrade.gradeId}
                year={picked}
              >
                <label className="flex items-center gap-2">
                  <span>Move selected to</span>
                  <Select className="w-auto" name="divisionId" required defaultValue="">
                    {/* no division chosen for you: one click must not allocate and print cards (Q20 A) */}
                    <option value="">Choose…</option>
                    {bulkDivisions.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.name}, {formatSeats(d.allocated, d.capacity)}
                        {isFull(d.allocated, d.capacity) ? ", full" : ""}
                      </option>
                    ))}
                  </Select>
                </label>
              </BulkAllocate>
            ) : undefined
          }
          empty={
            <EmptyList
              what="students"
              none="No approved students are waiting for a division."
              applied={queue.length ? applied : []}
              clearHref={here}
            />
          }
          columns={[
            { key: "no", header: "Adm. no.", phone: "line", type: "date", cell: (r) => r.admissionNo },
            {
              key: "name",
              header: "Student",
              phone: "title",
              cell: (r) =>
                appOf.has(r.id) ? (
                  <Link prefetch={false} href={`/applications/${appOf.get(r.id)}`} className={ROW_LINK}>
                    {r.name}
                    <LinkPending />
                  </Link>
                ) : (
                  <span className="font-semibold">{r.name}</span>
                ),
            },
            ...(multi
              ? [
                  {
                    key: "inst",
                    header: "Institution",
                    phone: "line" as const,
                    cell: (r: Row) => <InstitutionName name={nameOf(r.institutionId)} />,
                  },
                ]
              : []),
            { key: "grade", header: "Grade", phone: "line", type: "date", cell: (r) => formatGrade(r.grade) },
            {
              key: "type",
              header: "Type",
              phone: "line",
              cell: (r) => (
                <span className="text-muted-foreground">
                  {formatAdmissionType(r.admissionType ?? "new", { short: true })}
                </span>
              ),
            },
            {
              key: "division",
              header: "Division",
              cell: (r) =>
                r.divisions.length ? (
                  <Select
                    size="sm"
                    className="w-auto"
                    name="divisionId"
                    form={`allocate-${r.id}`}
                    aria-label={`Division for ${r.name}`}
                    required
                    defaultValue=""
                  >
                    {/* no division chosen for you: one click must not allocate and print cards (Q20 A) */}
                    <option value="">Choose…</option>
                    {r.divisions.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.name}, {formatSeats(d.allocated, d.capacity)}
                        {isFull(d.allocated, d.capacity) ? ", full" : ""}
                      </option>
                    ))}
                  </Select>
                ) : (
                  <span className="text-muted-foreground">No {formatGrade(r.grade)} division yet</span>
                ),
            },
            {
              key: "action",
              header: "Action",
              type: "actions",
              cell: (r) =>
                r.divisions.length ? (
                  <AllocateAction id={`allocate-${r.id}`} enrolmentId={r.id} year={picked} action={allocateOneAction} />
                ) : (
                  <Link
                    prefetch={false}
                    href={`/divisions?${new URLSearchParams({ institution: r.institutionId, grade: r.gradeId, ...(picked && { year: picked }) })}`}
                    className={buttonVariants({ variant: "link" })}
                  >
                    Create a division
                    <LinkPending />
                  </Link>
                ),
            },
          ]}
        />
      </ScrollBox>
      {done && (
        <Dialog title="Allocated" closeHref={here}>
          <p className="font-semibold">{done.name}</p>
          <MetaList>
            {done.admissionNo}
            {formatGrade(done.grade)}
            {`Division ${done.division}`}
            {formatSeats(done.allocated, done.capacity)}
          </MetaList>
          {done.allocated > done.capacity && (
            <Alert tone="warning" className="mt-3">
              Division {done.division} now has {done.allocated} students for {done.capacity} place
              {done.capacity === 1 ? "" : "s"}.
            </Alert>
          )}
          <p className="mt-3 text-sm text-muted-foreground">Enrolled. The ID card and OT card are ready to print.</p>
          <div className="mt-4 flex flex-wrap gap-2">
            <PrintButton href={`/api/documents/${done.idCard}`} label="Print ID card" />
            <PrintButton href={`/api/documents/${done.otCard}`} label="Print OT card" variant="secondary" />
          </div>
        </Dialog>
      )}
    </Page>
  );
}
