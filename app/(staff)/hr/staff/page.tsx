import { Plus } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { BooksHeader } from "@/components/books/BooksHeader";
import { LinkPending } from "@/components/LinkPending";
import { ReloadOnChange } from "@/components/ReloadOnChange";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { DateText } from "@/components/ui/date-text";

import { EmptyList } from "@/components/ui/empty-state";
import { Field } from "@/components/ui/field";
import { FilterBar, filtersOn } from "@/components/ui/filter-bar";
import { Page } from "@/components/ui/page";
import { Select } from "@/components/ui/select";
import { ROW_LINK, Table, type Column } from "@/components/ui/table";
import { requireUser } from "@/lib/auth";
import { authorize } from "@/lib/authz";
import { today } from "@/lib/db/applications";
import { hrScope } from "@/lib/db/hr/scope";
import { hrLists, staffList, type StaffRow } from "@/lib/db/hr/staff";
import { staffNotes } from "@/lib/hr/expiry";
import { LEAVING_REASON } from "@/lib/hr/labels";
import { staffFilters } from "@/lib/validators/hr";

/** H2, the staff list: who works here, what is missing or running out; whoever left is under Inactive, all kept. */
export default async function StaffPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const user = await requireUser();
  const sp = await searchParams;
  const scope = await hrScope(user, typeof sp.institution === "string" ? sp.institution : undefined);
  if (!scope) notFound();
  const { all, one } = scope;
  const f = staffFilters.parse(sp);
  const day = today();
  const [lists, rows] = await Promise.all([hrLists(one.id), staffList(one.id, f, day)]);
  const inactive = f.status === "inactive";
  const named = (id?: string) => lists.find((l) => l.id === id)?.name;
  const applied = filtersOn([
    ["status", inactive && "Inactive"],
    ["department", named(f.department)],
    ["jobTitle", named(f.jobTitle)],
  ]);
  const clearHref = `/hr/staff?institution=${one.id}`;
  const pick = (kind: "department" | "job_title") =>
    lists
      .filter((l) => l.kind === kind)
      .map((l) => (
        <option key={l.id} value={l.id}>
          {l.name}
        </option>
      ));

  const name: Column<StaffRow> = {
    key: "name",
    header: "Name",
    cell: (r) => (
      <Link prefetch={false} href={`/hr/staff/${r.id}`} className={ROW_LINK}>
        {r.name}
        <LinkPending />
      </Link>
    ),
  };
  const title: Column<StaffRow> = { key: "title", header: "Job title", phone: "line", cell: (r) => r.jobTitle };
  const joined: Column<StaffRow> = {
    key: "joined",
    header: "Joined",
    type: "date",
    cell: (r) => <DateText value={r.joinedOn} />,
  };
  const columns: Column<StaffRow>[] = inactive
    ? [
        name,
        title,
        joined,
        { key: "left", header: "Last working day", type: "date", cell: (r) => <DateText value={r.lastDay} /> },
        { key: "reason", header: "Reason", cell: (r) => r.leavingReason && LEAVING_REASON[r.leavingReason] },
      ]
    : [
        name,
        title,
        { key: "department", header: "Department", phone: "line", cell: (r) => r.department },
        joined,
        { key: "roles", header: "Login role", cell: (r) => r.loginRole },
        {
          key: "papers",
          header: "Documents",
          cell: (r) => (
            <ul className="flex flex-wrap gap-x-4">
              {staffNotes(r, day).map((n) => (
                <li key={n.text}>
                  {n.role ? (
                    <Badge role={n.role}>{n.text}</Badge>
                  ) : (
                    <span className="text-xs text-muted-foreground">{n.text}</span>
                  )}
                </li>
              ))}
            </ul>
          ),
        },
      ];

  return (
    <Page template="list">
      <BooksHeader
        title="Staff"
        count={rows.length}
        all={all}
        one={one}
        actions={
          authorize(user, "hr.manage", { institutionId: one.id }).ok && (
            <Link href={`/hr/staff/new?institution=${one.id}`} className={buttonVariants()}>
              <Plus aria-hidden="true" />
              Add staff
              <LinkPending />
            </Link>
          )
        }
      />
      <div className="grid gap-4">
        <ReloadOnChange>
          <FilterBar label="Staff filters" applied={applied} clearHref={clearHref}>
            <input type="hidden" name="institution" value={one.id} />
            <Field label="Status">
              <Select className="w-auto" name="status" defaultValue={f.status}>
                <option value="active">Active</option>
                <option value="inactive">Inactive</option>
              </Select>
            </Field>
            <Field label="Department">
              <Select className="w-auto" name="department" defaultValue={f.department ?? ""}>
                <option value="">All departments</option>
                {pick("department")}
              </Select>
            </Field>
            <Field label="Job title">
              <Select className="w-auto" name="jobTitle" defaultValue={f.jobTitle ?? ""}>
                <option value="">All job titles</option>
                {pick("job_title")}
              </Select>
            </Field>
          </FilterBar>
        </ReloadOnChange>
        <Table
          label="Staff"
          testId="staff"
          rows={rows}
          rowId={(r) => r.id}
          columns={columns}
          empty={
            <EmptyList
              what="staff"
              none="No staff records yet. Add staff starts the first one."
              applied={applied}
              clearHref={clearHref}
            />
          }
        />
      </div>
    </Page>
  );
}
