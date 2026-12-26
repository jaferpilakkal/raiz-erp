import Link from "next/link";
import type { ReactNode } from "react";
import { BooksHeader } from "@/components/books/BooksHeader";
import { LinkPending } from "@/components/LinkPending";
import { ReloadOnChange } from "@/components/ReloadOnChange";
import { PlaceWindow } from "@/components/transport/PlaceWindow";
import { routeText } from "@/components/transport/route-text";
import { buttonVariants } from "@/components/ui/button";
import { Empty } from "@/components/ui/empty";
import { EmptyList } from "@/components/ui/empty-state";
import { Field } from "@/components/ui/field";
import { FilterBar, filtersOn } from "@/components/ui/filter-bar";
import { Page } from "@/components/ui/page";
import { Select } from "@/components/ui/select";
import { ROW_LINK, Table, type Column } from "@/components/ui/table";
import { Tabs } from "@/components/ui/tabs";
import { nextYearStudents, type NextYearStudent } from "@/lib/db/transport/students";
import type { InstitutionYear } from "@/lib/db/years";
import { formatGrade, formatYear } from "@/lib/format";

/** Y8, Students for next year: what the coordinator checks before it begins. */
export async function NextYearStudents({
  all,
  one,
  next,
  yearField,
  param,
}: {
  all: { id: string; name: string }[];
  one: { id: string; name: string };
  next: InstitutionYear;
  /** The School year picker, the same as on this year's list. */
  yearField: ReactNode;
  param: (name: string) => string | undefined;
}) {
  const rows = await nextYearStudents(next);
  const kept = param("tab") === "kept";
  const unassigned = rows.filter((r) => !r.place);

  const areas = [...new Map(rows.flatMap((r) => (r.areaId ? [[r.areaId, r.areaName!] as const] : [])))].sort(
    ([, a], [, b]) => a.localeCompare(b, "en", { numeric: true }),
  );
  // a value left in the address that no child has any more narrows nothing
  const area = areas.find(([id]) => id === param("area"));
  const chosen: Record<string, string> = area ? { area: area[0] } : {};
  const applied = filtersOn([["area", area?.[1]]]);
  const shown = rows.filter((r) => !r.place !== kept && (!area || r.areaId === area[0]));

  const address = (tab: boolean, more: Record<string, string> = {}) =>
    `/transport/students?${new URLSearchParams({
      institution: one.id,
      year: next.label,
      ...(tab ? { tab: "kept" } : {}),
      ...more,
    })}`;
  const href = (more: Record<string, string> = {}, tab = kept) => address(tab, { ...chosen, ...more });
  const placing = rows.find((r) => r.id === param("place") && !r.place && !r.unbilled);

  const columns: Column<NextYearStudent>[] = [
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
      key: "grade",
      header: "Next year",
      phone: "line",
      cell: (r) => formatGrade(r.gradeName) + (r.newFamily ? ", new family" : ""),
    },
    {
      key: "area",
      header: "Area",
      phone: "line",
      cell: (r) => (
        <>
          {r.areaName ?? <Empty />}
          {!kept && r.was && <span className="block text-xs text-muted-foreground">this year {r.was}</span>}
        </>
      ),
    },
    ...(kept
      ? [
          {
            key: "route",
            header: "Route",
            phone: "pair" as const,
            type: "status" as const,
            cell: (r: NextYearStudent) =>
              r.place && routeText({ name: r.place.routeName, busNumber: r.place.busNumber, trip: r.place.trip }),
          },
        ]
      : [
          {
            key: "why",
            header: "Why",
            phone: "end" as const,
            type: "status" as const,
            cell: (r: NextYearStudent) => r.why,
          },
          {
            key: "place",
            header: "",
            type: "actions" as const,
            cell: (r: NextYearStudent) =>
              r.unbilled ? (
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
        ]),
  ];

  return (
    <Page template="list" className="grid gap-4">
      <div>
        <BooksHeader
          title="Students"
          count={rows.length}
          all={all}
          one={one}
          keep={{ year: next.label, ...(kept ? { tab: "kept" } : {}) }}
          note={formatYear(next.label)}
        />
        <Tabs
          label="Students"
          items={[
            { href: href({}, false), label: "Not assigned", count: unassigned.length, current: !kept },
            { href: href({}, true), label: "Keeps the place", count: rows.length - unassigned.length, current: kept },
          ]}
        />
      </div>
      <ReloadOnChange>
        <FilterBar label="Student filters" applied={applied} clearHref={address(kept)}>
          <input type="hidden" name="institution" value={one.id} />
          {kept && <input type="hidden" name="tab" value="kept" />}
          {yearField}
          <Field label="Area">
            <Select key={chosen.area ?? ""} className="w-auto" name="area" defaultValue={chosen.area ?? ""}>
              <option value="">All areas</option>
              {areas.map(([id, name]) => (
                <option key={id} value={id}>
                  {name}
                </option>
              ))}
            </Select>
          </Field>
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
              kept
                ? "No student has a place for next year yet. A place goes on by itself when the re-registration is approved."
                : "Every student who uses transport next year has a place."
            }
            applied={applied}
            clearHref={address(kept)}
          />
        }
        columns={columns}
      />
      {placing && <PlaceWindow key={placing.id} child={placing} closeHref={href()} />}
    </Page>
  );
}
