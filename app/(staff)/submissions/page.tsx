import { Plus } from "lucide-react";
import { Page } from "@/components/ui/page";
import { PageHeader } from "@/components/ui/page-header";
import { notFound } from "next/navigation";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import Link from "next/link";
import { ActionForm } from "@/components/ActionForm";
import { LinkPending } from "@/components/LinkPending";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Field } from "@/components/ui/field";
import { FilterBar } from "@/components/ui/filter-bar";
import { ROW_LINK, Table, type Column } from "@/components/ui/table";
import { FLAG_LABEL } from "@/lib/applications/flags";
import { buttonVariants } from "@/components/ui/button";
import { Empty } from "@/components/ui/empty";
import { Flags } from "@/components/ui/flags";
import { SIBLING_RESULT_ROLE, STATUS_ROLE } from "@/components/ui/status-roles";
import { Tabs } from "@/components/ui/tabs";
import { EmptyList } from "@/components/ui/empty-state";
import { bulkApproveAction } from "@/lib/actions/review";
import { parseFilters } from "@/lib/applications/filters";
import { ReloadOnChange } from "@/components/ReloadOnChange";
import { isReference } from "@/lib/applications/reference";
import { SIBLING_FILTER_LABEL, siblingLabel, STATUS_LABEL } from "@/lib/applications/labels";
import { requireUser } from "@/lib/auth";
import { may } from "@/lib/authz";
import { visibleInstitutions } from "@/lib/auth/profile";
import { LIST_CAP, listApplications, statusCounts, STATUS_TABS, type ApplicationRow } from "@/lib/db/applications";
import { formatAdmissionType, formatGrade } from "@/lib/format";
import { OPEN_STATUSES } from "@/lib/workflows/transitions";
import { ScrollBox } from "@/components/ui/scroll-box";
import { ExportMenu } from "@/components/ui/export-menu";
import { InstitutionName } from "@/components/ui/institution-name";

const TAB_LABEL = {
  all: "All",
  submitted: "Submitted",
  needs_info: "Needs info",
  approved: "Approved",
  enrolled: "Enrolled",
  rejected: "Rejected",
};
/** What an empty tab means, when no filter is the reason. */
const NONE: Record<keyof typeof TAB_LABEL, string> = {
  all: "No forms yet. A form appears here when a parent sends it.",
  submitted: "No form is waiting for approval.",
  needs_info: "No form is waiting for information from a parent.",
  approved: "No approved student is waiting for a division.",
  enrolled: "No student is enrolled yet.",
  rejected: "No form has been rejected.",
};
/** Bulk approve takes only forms with a confirmed number and no open flags (requirements §6 Q2); the server re-checks. */
const blockedReason = (r: ApplicationRow) =>
  !OPEN_STATUSES.includes(r.status)
    ? "Not waiting for approval"
    : r.admissionNo === null
      ? "Confirm the admission number first"
      : r.flags.length
        ? `Open: ${r.flags.map((x) => FLAG_LABEL[x]).join(", ")}`
        : null;

export default async function SubmissionsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const sp = await searchParams;
  const user = await requireUser();
  if (!may(user, "application.review")) notFound();
  const f = parseFilters(sp);
  // the tab that was open: a search looks in all of them, and the tab is back once the box is empty
  const tab = parseFilters({ ...sp, q: undefined }).status ?? "all";
  const [institutions, rows, counts] = await Promise.all([
    visibleInstitutions(user, "application.review"),
    listApplications(user, f),
    statusCounts(user, { ...f, q: undefined }), // what each tab holds: opening one ends the search
  ]);
  const multi = institutions.length > 1;
  const canApprove = may(user, "application.approve");
  const qs = (over: Record<string, string | undefined>) => {
    const p = new URLSearchParams();
    const cur: Record<string, string | undefined> = {
      status: tab, // no status would be Submitted: "All" is carried as itself
      institution: f.institutionId,
      type: f.type,
      sibling: f.sibling,
      q: f.q,
      ...over,
    };
    for (const [k, v] of Object.entries(cur)) if (v) p.set(k, v);
    return p.toString();
  };
  const applied = [
    f.institutionId && institutions.find((i) => i.id === f.institutionId)?.name,
    f.type && formatAdmissionType(f.type),
    f.sibling && f.sibling !== "any" && `Sibling: ${SIBLING_FILTER_LABEL[f.sibling]}`,
    f.q && `Search: ${f.q}`,
  ].filter((x): x is string => !!x);
  const clearHref = applied.length
    ? `/submissions?${qs({ institution: undefined, type: undefined, sibling: undefined, q: undefined })}`
    : undefined;
  const columns: Column<ApplicationRow>[] = [
    { key: "adm", header: "Adm. no.", type: "date", cell: (r) => r.admissionNo ?? r.claimedAdmissionNo ?? <Empty /> },
    {
      key: "student",
      header: "Student",
      cell: (r) => (
        <Link prefetch={false} href={`/applications/${r.id}`} className={ROW_LINK}>
          {r.studentName}
          <LinkPending />
        </Link>
      ),
    },
    ...(multi
      ? [
          {
            key: "inst",
            header: "Institution",
            cell: (r: ApplicationRow) => <InstitutionName name={r.institutionName} />,
          },
        ]
      : []),
    { key: "type", header: "Type", cell: (r) => formatAdmissionType(r.admissionType, { short: true }) },
    { key: "grade", header: "Grade", type: "date", cell: (r) => formatGrade(r.gradeName) },
    {
      key: "sibling",
      header: "Sibling",
      cell: (r) =>
        siblingLabel(r) === "\u2014" ? (
          <Empty />
        ) : (
          <Badge role={SIBLING_RESULT_ROLE[siblingLabel(r) as keyof typeof SIBLING_RESULT_ROLE]}>
            {siblingLabel(r)}
          </Badge>
        ),
    },
    { key: "transport", header: "Transport", cell: (r) => (r.transportOptIn ? r.areaName : <Empty />) },
    {
      key: "status",
      header: "Status",
      type: "status",
      cell: (r) => <Badge role={STATUS_ROLE[r.listStatus]}>{STATUS_LABEL[r.listStatus]}</Badge>,
    },
    { key: "flags", header: "Flags", cell: (r) => <Flags flags={r.flags} withoutSibling /> },
  ];
  const added = isReference(sp.added) ? sp.added : null;
  return (
    <Page template="list" className="grid gap-4">
      <PageHeader
        title="Submissions"
        count={rows.length}
        actions={
          <>
            <ExportMenu href={`/api/submissions/export?${qs({})}`} />
            <Link prefetch={false} href="/submissions/new" className={buttonVariants()}>
              <Plus aria-hidden="true" />
              Manual entry
              <LinkPending />
            </Link>
          </>
        }
      />
      {added && (
        <Alert tone="success">
          <p role="status">
            Form saved. Reference <strong>{added}</strong>.
          </p>
        </Alert>
      )}
      <Tabs
        label="Status"
        items={STATUS_TABS.map((t) => ({
          href: `/submissions?${qs({ status: t, q: undefined })}`,
          label: TAB_LABEL[t],
          count: counts[t],
          current: t === (f.q ? "all" : tab),
        }))}
      />
      <ReloadOnChange>
        <FilterBar label="Filter submissions" applied={applied} clearHref={clearHref} align="end">
          <input type="hidden" name="status" value={tab} />
          {multi && (
            <Field label="Institution" className="w-48">
              <Select name="institution" defaultValue={f.institutionId ?? ""}>
                <option value="">All my institutions</option>
                {institutions.map((i) => (
                  <option key={i.id} value={i.id}>
                    {i.name}
                  </option>
                ))}
              </Select>
            </Field>
          )}
          <Field label="Type" className="w-44">
            <Select name="type" defaultValue={f.type ?? ""}>
              <option value="">All types</option>
              <option value="new">New</option>
              <option value="re_registration">Re-registration</option>
            </Select>
          </Field>
          <Field label="Sibling" className="w-48">
            <Select name="sibling" defaultValue={f.sibling ?? ""}>
              <option value="">Any</option>
              {Object.entries(SIBLING_FILTER_LABEL).map(([v, l]) => (
                <option key={v} value={v}>
                  {l}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Search" className="min-w-0 flex-[1_1_14rem]">
            <Input name="q" defaultValue={f.q ?? ""} placeholder="Search name, admission no. or mobile" />
          </Field>
        </FilterBar>
      </ReloadOnChange>
      <ScrollBox data-testid="submissions" className="min-w-0 overflow-x-auto">
        <Table
          showCount
          label="Submissions"
          rows={rows}
          rowId={(r) => r.id}
          rowLabel={(r) => r.studentName}
          select={
            canApprove
              ? {
                  form: "bulk-approve",
                  name: (r) => `approve.${r.id}`,
                  allLabel: "Select every form that can be approved",
                  blocked: blockedReason,
                }
              : undefined
          }
          bulk={<ActionForm id="bulk-approve" action={bulkApproveAction} submit="Approve" />}
          columns={columns}
          empty={<EmptyList what="forms" none={NONE[tab]} applied={applied} clearHref={clearHref} />}
        />
      </ScrollBox>
      {rows.length === LIST_CAP && (
        <p className="text-sm text-muted-foreground">
          Showing the newest {LIST_CAP} forms. Narrow the filters, or export to get every row.
        </p>
      )}
    </Page>
  );
}
