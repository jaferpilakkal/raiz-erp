import { Plus } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ActionForm } from "@/components/ActionForm";
import { BooksHeader } from "@/components/books/BooksHeader";
import { DialogForm } from "@/components/books/DialogForm";
import { Dialog } from "@/components/Dialog";
import { APPRAISAL_COLUMNS } from "@/components/hr/appraisals";
import { StartFields } from "@/components/hr/AppraisalFields";
import { ReloadOnChange } from "@/components/ReloadOnChange";
import { buttonVariants } from "@/components/ui/button";
import { EmptyList } from "@/components/ui/empty-state";
import { Field } from "@/components/ui/field";
import { FilterBar, filtersOn } from "@/components/ui/filter-bar";
import { MetaList } from "@/components/ui/meta-list";
import { Page } from "@/components/ui/page";
import { Select } from "@/components/ui/select";
import { Table, type Column } from "@/components/ui/table";
import { removeAppraisalAction, startAppraisalAction } from "@/lib/actions/hr";
import { requireUser } from "@/lib/auth";
import { authorize } from "@/lib/authz";
import { today } from "@/lib/db/applications";
import { appraisalList, appraisalPeople, holdersOf, type AppraisalRow } from "@/lib/db/hr/appraisals";
import { hrScope } from "@/lib/db/hr/scope";
import { hrYears, inYear } from "@/lib/db/hr/years";
import { formatYear } from "@/lib/format";
import { APPRAISAL_STATE, fillerOf, fillerText, fills } from "@/lib/hr/appraisal";
import { monthsFrom } from "@/lib/hr/days";

type State = AppraisalRow["state"];

/** H10, the appraisals: all of an institution's for HR, the ones they fill in for a coordinator. */
export default async function AppraisalsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const user = await requireUser();
  const sp = await searchParams;
  const scope = await hrScope(user, typeof sp.institution === "string" ? sp.institution : undefined, [
    "hr.read",
    "appraisal.fill",
  ]);
  if (!scope) notFound();
  const { all, one } = scope;
  const day = today();
  const state = typeof sp.state === "string" && Object.hasOwn(APPRAISAL_STATE, sp.state) ? (sp.state as State) : null;
  const reads = authorize(user, "hr.read", { institutionId: one.id }).ok;
  const manages = authorize(user, "hr.manage", { institutionId: one.id }).ok;
  const [found, years, coordinators, hrs] = await Promise.all([
    appraisalList(one.id),
    hrYears(one.id, day),
    holdersOf([one.id], "academic_coordinator"),
    holdersOf([one.id], "hr"),
  ]);
  const seen = found.filter((a) => (reads ? a.institutionId === one.id : fills(user, a)));
  // the year it was finished in, else the one it was started in
  const { year, rows: ofYear, offered } = inYear(years, sp.year, seen, (a) => a.finishedOn ?? a.startedOn);
  const rows = ofYear.filter((a) => !state || a.state === state);
  const names = { academic_coordinator: coordinators, hr: hrs, super_admin: [] };

  const here = `/hr/appraisals?${new URLSearchParams({ institution: one.id, year: year.id, ...(state && { state }) })}`;
  const clearHref = `/hr/appraisals?institution=${one.id}`;
  const columns: Column<AppraisalRow>[] = [
    { key: "who", header: "Who", cell: (a) => a.name },
    APPRAISAL_COLUMNS.period,
    {
      key: "by",
      header: "Filled in by",
      cell: (a) => {
        const filler = fillerOf(a.held);
        const name = a.filledBy ?? names[filler].map((h) => h.name).join(", ");
        return (
          <MetaList>
            {name && <span className="text-sm text-foreground">{name}</span>}
            {fillerText(filler)}
          </MetaList>
        );
      },
    },
    APPRAISAL_COLUMNS.state,
    APPRAISAL_COLUMNS.average,
    {
      key: "actions",
      header: "",
      type: "actions",
      cell: (a) => (
        <span className="inline-flex flex-wrap items-center justify-end gap-3">
          {manages && a.state === "to_fill" && a.userId !== user.id && (
            <ActionForm action={removeAppraisalAction.bind(null, a.id)} submit="Remove" />
          )}
          {(a.state !== "to_fill" || fills(user, a)) && (
            <Link
              href={`/hr/appraisals/${a.id}`}
              prefetch={false}
              className={`${buttonVariants({ variant: a.state === "finished" ? "secondary" : "primary", size: "sm" })} ${a.state === "to_fill" ? "" : "row-link"}`}
              aria-label={`${a.state === "to_fill" ? "Fill in" : "Open"} the appraisal of ${a.name}`}
            >
              {a.state === "to_fill" ? "Fill in" : "Open"}
            </Link>
          )}
        </span>
      ),
    },
  ];

  const starting = manages && sp.start !== undefined;
  const people = starting ? await appraisalPeople(one.id, day) : [];
  return (
    <Page template="list">
      <BooksHeader
        title="Appraisals"
        all={all}
        one={one}
        actions={
          manages && (
            <Link href={`${here}&start=1`} scroll={false} className={buttonVariants()}>
              <Plus aria-hidden="true" />
              Start appraisal
            </Link>
          )
        }
      />
      <div className="grid gap-4">
        <ReloadOnChange>
          <FilterBar
            label="Appraisal filters"
            applied={filtersOn([["state", state && APPRAISAL_STATE[state].label]])}
            clearHref={clearHref}
          >
            <input type="hidden" name="institution" value={one.id} />
            <Field label="Year">
              <Select className="w-auto" name="year" defaultValue={year.id}>
                {offered.map((y) => (
                  <option key={y.id} value={y.id}>
                    {formatYear(y.label)}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="State">
              <Select className="w-auto" name="state" defaultValue={state ?? ""}>
                <option value="">All states</option>
                {Object.entries(APPRAISAL_STATE).map(([value, s]) => (
                  <option key={value} value={value}>
                    {s.label}
                  </option>
                ))}
              </Select>
            </Field>
          </FilterBar>
        </ReloadOnChange>
        <Table
          label="Appraisals"
          testId="appraisals"
          showCount
          rows={rows}
          rowId={(a) => a.id}
          columns={columns}
          empty={
            <EmptyList
              what="appraisals"
              none={`No appraisal in ${formatYear(year.label)}.`}
              applied={state ? [state] : []}
              clearHref={clearHref}
            />
          }
        />
      </div>
      {starting && (
        <Dialog title="Start appraisal" closeHref={here} closeButton={false}>
          <DialogForm action={startAppraisalAction} submit="Start" closeHref={here}>
            <StartFields
              months={monthsFrom(`${Number(day.slice(0, 4)) - 2}${day.slice(4, 7)}`, 13)}
              people={people
                .filter((p) => p.userId !== user.id)
                .map((p) => {
                  const filler = fillerOf(p.held);
                  const by = names[filler].map((h) => h.name).join(" or ") || fillerText(filler);
                  const why = { academic_coordinator: "teaches", hr: null, super_admin: "is HR or a coordinator" }[filler]; // prettier-ignore
                  return { id: p.id, name: p.name, filler: `Filled in by ${by}${why ? `, because ${p.name} ${why}` : ""}.` }; // prettier-ignore
                })}
            />
          </DialogForm>
        </Dialog>
      )}
    </Page>
  );
}
