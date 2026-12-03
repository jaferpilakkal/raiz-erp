import { MetaList } from "@/components/ui/meta-list";
import { Page } from "@/components/ui/page";
import { PageHeader } from "@/components/ui/page-header";
import Link from "next/link";
import { Select } from "@/components/ui/select";
import { notFound } from "next/navigation";
import { AllocateAction } from "@/components/AllocateAction";
import { Dialog } from "@/components/Dialog";
import { LinkPending } from "@/components/LinkPending";
import { PrintButton } from "@/components/PrintButton";
import { Alert } from "@/components/ui/alert";
import { buttonVariants } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Table } from "@/components/ui/table";
import { allocateOneAction } from "@/lib/actions/divisions";
import { requireUser } from "@/lib/auth";
import { can } from "@/lib/authz";
import { allocatedStudent, allocationQueue } from "@/lib/db/divisions";
import { formatAdmissionType, formatGrade, formatSeats, formatYear, isFull } from "@/lib/format";
import { ScrollBox } from "@/components/ui/scroll-box";

/**
 * Every approved student waiting for a division, across grades, each allocated from its own row (owner, 23 Nov 2026).
 * Allocating is screen 8's Allocate for one student: Enrolled, ID and OT cards; the row then leaves the list, and the
 * "Allocated" dialog (`?allocated=<enrolment>`, owner 24 Nov 2026) confirms it with that student's cards to print.
 */
export default async function AllocatePage({ searchParams }: { searchParams: Promise<{ allocated?: string }> }) {
  const user = await requireUser();
  if (!can[user.role].has("enrolment.allocate")) notFound();
  const { allocated } = await searchParams;
  const [{ institutions, year, rows }, done] = await Promise.all([
    allocationQueue(user),
    typeof allocated === "string" ? allocatedStudent(user, allocated) : null,
  ]);
  type Row = (typeof rows)[number];
  const multi = institutions.length > 1;
  const centre = (id: string) => institutions.find((i) => i.id === id)?.name;

  return (
    <Page template="list" className="grid gap-4">
      <PageHeader
        title="Allocation"
        count={rows.length}
        meta={year && <MetaList>{formatYear(year.label, { ay: true })}</MetaList>}
      />
      <ScrollBox data-testid="allocate" className="min-w-0 overflow-x-auto lg:overflow-visible">
        <Table
          showCount
          label="Approved students waiting for a division"
          rows={rows}
          rowId={(r) => r.id}
          empty={<EmptyState centered>No approved students are waiting for a division.</EmptyState>}
          columns={[
            { key: "no", header: "Adm. no.", type: "date", cell: (r) => r.admissionNo },
            { key: "name", header: "Student", cell: (r) => <span className="font-medium">{r.name}</span> },
            ...(multi ? [{ key: "inst", header: "Institution", cell: (r: Row) => centre(r.institutionId) }] : []),
            { key: "grade", header: "Grade", type: "date", cell: (r) => formatGrade(r.grade) },
            {
              key: "type",
              header: "Type",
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
                  <AllocateAction id={`allocate-${r.id}`} enrolmentId={r.id} action={allocateOneAction} />
                ) : (
                  <Link
                    prefetch={false}
                    href={`/divisions?${new URLSearchParams({ institution: r.institutionId, grade: r.gradeId })}`}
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
        <Dialog title="Allocated" closeHref="/allocate">
          <p className="font-medium">{done.name}</p>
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
