import Link from "next/link";
import { notFound } from "next/navigation";
import { BooksHeader } from "@/components/books/BooksHeader";
import { LinkPending } from "@/components/LinkPending";
import { PrintButton } from "@/components/PrintButton";
import { ReloadOnChange } from "@/components/ReloadOnChange";
import { NextYearStudents } from "@/components/transport/NextYearStudents";
import { PlaceWindow } from "@/components/transport/PlaceWindow";
import { routeText } from "@/components/transport/route-text";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Empty } from "@/components/ui/empty";
import { EmptyList } from "@/components/ui/empty-state";
import { ExportMenu } from "@/components/ui/export-menu";
import { Field } from "@/components/ui/field";
import { FilterBar, type Applied } from "@/components/ui/filter-bar";
import { Page } from "@/components/ui/page";
import { Select } from "@/components/ui/select";
import { ROW_LINK, Table } from "@/components/ui/table";
import { Tabs } from "@/components/ui/tabs";
import { AddLink } from "@/components/ui/page-header";
import { requireUser } from "@/lib/auth";
import { hrScope } from "@/lib/db/hr/scope";
import { reregYears } from "@/lib/db/reregistration";
import { transportStudents, type TransportStudent } from "@/lib/db/transport/students";
import { formatClass, formatGrade, formatYear } from "@/lib/format";
import { filtered, known, type TransportFilter } from "@/lib/transport/filter";

/** What each filter narrows by; `text` names the option. In the order of R2. */
const FILTERS: {
  name: string;
  key: keyof Omit<TransportFilter, "unassigned">;
  label: string;
  all: string;
  of: (s: TransportStudent) => [value: string, text: string, order?: number] | null;
}[] = [
  {
    name: "grade",
    key: "gradeId",
    label: "Grade",
    all: "All grades",
    of: (s) => [s.gradeId, formatGrade(s.gradeName), s.gradeSequence],
  },
  {
    name: "division",
    key: "divisionId",
    label: "Division",
    all: "All divisions",
    of: (s) => (s.divisionId ? [s.divisionId, formatClass(s.gradeName, s.divisionName), s.gradeSequence] : null),
  },
  {
    name: "area",
    key: "areaId",
    label: "Area",
    all: "All areas",
    of: (s) => (s.areaId ? [s.areaId, s.areaName!] : null),
  },
  {
    name: "bus",
    key: "busId",
    label: "Bus",
    all: "All buses",
    of: (s) => s.place && [s.place.busId, s.place.busNumber],
  },
  {
    name: "route",
    key: "routeId",
    label: "Route",
    all: "All routes",
    of: (s) => s.place && [s.place.routeId, s.place.routeName],
  },
];

/** R2, Students: everyone marked "transport required", from approval until they leave. */
export default async function TransportStudentsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const user = await requireUser();
  const sp = await searchParams;
  const param = (name: string) => (typeof sp[name] === "string" ? sp[name] : undefined);
  const scope = await hrScope(user, param("institution"), ["transport.manage"]);
  if (!scope) notFound();
  const { all, one } = scope;
  const { now, next } = await reregYears(one.id);
  const nextChosen = !!next && param("year") === next.label;
  // offered once there is a year after this one; this year's own value reads as no year
  const yearField = now && next && (
    <Field label="School year">
      <Select
        key={nextChosen ? next.label : now.label}
        className="w-auto"
        name="year"
        defaultValue={nextChosen ? next.label : now.label}
      >
        {[next, now].map((y) => (
          <option key={y.id} value={y.label}>
            {formatYear(y.label)}
          </option>
        ))}
      </Select>
    </Field>
  );
  if (nextChosen) return <NextYearStudents all={all} one={one} next={next} yearField={yearField} param={param} />;
  const rows = await transportStudents(one.id);
  const unassigned = param("tab") === "unassigned";

  const given = known(rows, {
    ...Object.fromEntries(FILTERS.map((f) => [f.key, param(f.name)])),
    unassigned,
  });
  const chosen: Record<string, string> = {};
  const applied: Applied[] = [];
  const filters = FILTERS.map((f) => {
    // a division is offered within the chosen grade only
    const from = f.name === "division" && given.gradeId ? rows.filter((r) => r.gradeId === given.gradeId) : rows;
    const found = new Map(
      from.flatMap((r) => {
        const o = f.of(r);
        return o ? [[o[0], { text: o[1], order: o[2] ?? 0 }] as const] : [];
      }),
    );
    const options = [...found].sort(
      ([, a], [, b]) => a.order - b.order || a.text.localeCompare(b.text, "en", { numeric: true }),
    );
    const value = given[f.key] ?? "";
    if (value) {
      chosen[f.name] = value;
      applied.push({ name: f.name, text: found.get(value)!.text });
    }
    return { ...f, options, value };
  });
  const shown = filtered(rows, given);
  const taken = new URLSearchParams({ institution: one.id, ...(unassigned ? { tab: "unassigned" } : {}), ...chosen });

  const href = (more: Record<string, string> = {}, tab = unassigned) =>
    `/transport/students?${new URLSearchParams({
      institution: one.id,
      ...(tab ? { tab: "unassigned" } : {}),
      ...chosen,
      ...more,
    })}`;
  const clearHref = `/transport/students?institution=${one.id}${unassigned ? "&tab=unassigned" : ""}`;
  const placing = rows.find((r) => r.id === param("place") && !r.place && !r.unbilled);

  return (
    <Page template="list" className="grid gap-4">
      <div>
        <BooksHeader
          title="Students"
          count={rows.length}
          all={all}
          one={one}
          keep={unassigned ? { tab: "unassigned" } : {}}
          actions={
            <>
              <ExportMenu href={`/api/transport/students/export?${taken}`} />
              <PrintButton href={`/print/transport-students?${taken}`} variant="secondary" />
              <AddLink prefetch={false} href={`/transport/students/add?institution=${one.id}`}>
                Add student
              </AddLink>
            </>
          }
        />
        <Tabs
          label="Students"
          items={[
            { href: href({}, false), label: "All", current: !unassigned },
            { href: href({}, true), label: "Not assigned", current: unassigned },
          ]}
        />
      </div>
      <ReloadOnChange>
        <FilterBar label="Student filters" applied={applied} clearHref={clearHref}>
          <input type="hidden" name="institution" value={one.id} />
          {unassigned && <input type="hidden" name="tab" value="unassigned" />}
          {yearField}
          {filters.map((f) => (
            <Field key={f.name} label={f.label}>
              <Select key={f.value} className="w-auto" name={f.name} defaultValue={f.value}>
                <option value="">{f.all}</option>
                {f.options.map(([value, o]) => (
                  <option key={value} value={value}>
                    {o.text}
                  </option>
                ))}
              </Select>
            </Field>
          ))}
        </FilterBar>
      </ReloadOnChange>
      <Table
        showCount
        label="Students"
        testId="transport-students"
        rows={shown}
        rowId={(r) => r.id}
        person={(r) => r.name}
        empty={
          <EmptyList
            what="students"
            none={
              rows.length
                ? "Every student who uses transport has a place."
                : "No student needs transport yet. A student is listed here once their form is approved with transport."
            }
            applied={applied}
            clearHref={clearHref}
          />
        }
        columns={[
          {
            key: "name",
            header: "Student",
            cell: (r) => (
              <Link prefetch={false} href={`/transport/students/${r.id}?institution=${one.id}`} className={ROW_LINK}>
                {r.name}
                <LinkPending />
              </Link>
            ),
          },
          {
            key: "class",
            header: "Class",
            phone: "line",
            type: "date",
            cell: (r) =>
              r.divisionName ? (
                formatClass(r.gradeName, r.divisionName)
              ) : (
                <Badge role="neutral">Approved, no division yet</Badge>
              ),
          },
          { key: "area", header: "Area", phone: "line", cell: (r) => r.areaName ?? <Empty /> },
          { key: "point", header: "Pick-up and drop point", cell: (r) => r.pickupPoint || <Empty /> },
          {
            key: "route",
            header: "Route",
            type: "status",
            cell: (r) =>
              r.place ? (
                routeText({ name: r.place.routeName, busNumber: r.place.busNumber, trip: r.place.trip })
              ) : r.unbilled ? (
                <span className="text-muted-foreground">{r.unbilled}</span>
              ) : (
                <Link
                  prefetch={false}
                  scroll={false}
                  href={href({ place: r.id })}
                  aria-label={`Place ${r.name}`}
                  className={buttonVariants({ variant: "secondary", size: "sm" })}
                >
                  Place
                  <LinkPending />
                </Link>
              ),
          },
        ]}
      />
      {placing && <PlaceWindow key={placing.id} child={placing} closeHref={href()} />}
    </Page>
  );
}
