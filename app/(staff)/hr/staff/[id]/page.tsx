import { notFound } from "next/navigation";
import { z } from "zod";
import { Seen } from "@/components/books/Seen";
import { SalaryFields } from "@/components/hr/SalaryFields";
import { BankFields, FileFields, JobFields, PersonFields } from "@/components/hr/StaffFields";
import { LockSection } from "@/components/LockSection";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { DateText } from "@/components/ui/date-text";
import { DescriptionList } from "@/components/ui/description-list";
import { Field } from "@/components/ui/field";
import { InstitutionName } from "@/components/ui/institution-name";
import { Page } from "@/components/ui/page";
import { PageHeader } from "@/components/ui/page-header";
import { Select } from "@/components/ui/select";
import { STATUS_ROLE } from "@/components/ui/status-roles";
import { Table } from "@/components/ui/table";
import { Tag } from "@/components/ui/tag";
import { saveSalaryAction, saveStaffAction, saveStaffFilesAction } from "@/lib/actions/hr";
import { unlockAction } from "@/lib/actions/unlock";
import { requireUser } from "@/lib/auth";
import { authorize } from "@/lib/authz";
import { nextMonth } from "@/lib/books/dates";
import { stamp } from "@/lib/books/seen";
import { today } from "@/lib/db/applications";
import { sectionOf, staffRecord } from "@/lib/db/hr/staff";
import { formatIban, formatMonth, formatPhone } from "@/lib/format";
import { leftText } from "@/lib/hr/expiry";
import { CONTRACT_TYPE, FILE_KINDS, FILE_LABEL, GENDER } from "@/lib/hr/labels";
import type { StaffSection } from "@/lib/validators/hr";

/** The months a new salary may start from: a year back, as far as the joining month, to a year ahead. */
function startMonths(joinedOn: string, now: string): string[] {
  const yearAgo = `${Number(now.slice(0, 4)) - 1}${now.slice(4, 7)}`;
  const months = [joinedOn.slice(0, 7) > yearAgo ? joinedOn.slice(0, 7) : yearAgo];
  const last = `${Number(now.slice(0, 4)) + 1}${now.slice(4, 7)}`;
  while (months.at(-1)! < last) months.push(nextMonth(months.at(-1)!));
  return months;
}

/** H3, a staff profile: everything about one person, each part read-only behind its own switch. */
export default async function StaffProfilePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await requireUser();
  const r = z.uuid().safeParse(id).success ? await staffRecord(id) : null;
  if (!r || !authorize(user, "hr.read", r.member).ok) notFound();
  const { member: m, lists, salaries, files } = r;
  const day = today();
  const closed = !authorize(user, "hr.manage", m).ok;
  const active = !m.lastDay || m.lastDay >= day;
  const listed = (item: string | null) => lists.find((l) => l.id === item)?.name;
  const unlock = (section: string) => unlockAction.bind(null, "staff", section, id);
  const part = (section: StaffSection) => ({
    closed,
    onUnlock: unlock(section),
    onSave: saveStaffAction.bind(null, id, section),
  });
  const seen = (section: StaffSection) => <Seen value={stamp(sectionOf(m, section))} />;
  const file = (kind: string, label: string) => (
    <a
      href={`/api/staff-files/${id}/${kind}`}
      target="_blank"
      rel="noreferrer"
      className={buttonVariants({ variant: "link" })}
    >
      {label}
    </a>
  );

  const current = salaries.find((s) => s.month <= day.slice(0, 7));
  const allowances = lists.filter((l) => l.kind === "allowance");
  const paid = allowances.filter((a) => salaries.some((s) => s.allowances[a.id]));
  const newest = salaries[0];

  return (
    <Page template="record" className="grid gap-5">
      <PageHeader
        title={m.fullName}
        breadcrumb={[{ label: "Staff", href: `/hr/staff?institution=${m.institutionId}` }, { label: m.fullName }]}
        status={
          <Badge role={active ? STATUS_ROLE.active : STATUS_ROLE.withdrawn}>{active ? "Active" : "Inactive"}</Badge>
        }
        meta={
          <p className="text-sm text-muted-foreground">
            <InstitutionName name={r.institutionName} />
          </p>
        }
      />
      <div className="grid gap-x-8 gap-y-6 lg:grid-cols-2">
        <LockSection
          title="Person"
          {...part("person")}
          grid
          view={
            <DescriptionList
              columns={2}
              items={[
                { label: "Full name", value: m.fullName },
                { label: "Date of birth", value: <DateText value={m.dob} /> },
                { label: "Gender", value: m.gender && GENDER[m.gender] },
                { label: "Nationality", value: m.nationality },
                { label: "Mobile", value: m.mobile && formatPhone(m.mobile) },
                { label: "Email", value: m.email },
                { label: "Emergency contact number", value: m.emergencyMobile && formatPhone(m.emergencyMobile) },
                { label: "Photo", value: m.photoPath && file("photo", "Open photo") },
              ]}
            />
          }
          fields={
            <>
              {seen("person")}
              <PersonFields r={m} />
            </>
          }
        />
        <LockSection
          title="Job"
          {...part("job")}
          grid
          view={
            <DescriptionList
              columns={2}
              items={[
                { label: "Job title", value: listed(m.jobTitleId) },
                { label: "Department", value: listed(m.departmentId) },
                { label: "Employed by", value: r.institutionName },
                { label: "Joining date", value: <DateText value={m.joinedOn} /> },
                { label: "Contract type", value: m.contractType && CONTRACT_TYPE[m.contractType] },
                { label: "Probation ends", value: m.probationEnds && <DateText value={m.probationEnds} /> },
                { label: "Contract ends", value: m.contractEnds && <DateText value={m.contractEnds} /> },
                { label: "Ministry person number", value: m.ministryNo },
              ]}
            />
          }
          fields={
            <>
              {seen("job")}
              <JobFields r={m} lists={lists} employer={r.institutionName} />
            </>
          }
        />
        <LockSection
          title="Salary"
          closed={closed}
          onUnlock={unlock("salary")}
          onSave={saveSalaryAction.bind(null, id)}
          view={
            <Table
              label="Salary"
              testId="salary"
              rows={salaries}
              rowId={(s) => s.id}
              empty={null}
              columns={[
                {
                  key: "from",
                  header: "From",
                  type: "date",
                  cell: (s) => (
                    <span className="inline-flex items-center gap-2">
                      {formatMonth(s.month)}
                      {s === current && <Tag>now</Tag>}
                    </span>
                  ),
                },
                { key: "basic", header: "Basic", type: "money", cell: (s) => s.basic },
                ...paid.map((a) => ({
                  key: a.id,
                  header: a.name,
                  type: "money" as const,
                  cell: (s: (typeof salaries)[number]) => s.allowances[a.id] ?? 0,
                })),
                { key: "total", header: "Total", type: "money", cell: (s) => s.total },
              ]}
            />
          }
          fields={
            <>
              <Seen value={stamp(salaries)} />
              <p className="text-sm text-muted-foreground">
                A new salary counts from its month on. The months before it keep theirs.
              </p>
              <Field label="From" required>
                <Select name="fromMonth" defaultValue="" className="w-auto" required>
                  <option value="">Choose</option>
                  {startMonths(m.joinedOn!, day).map((month) => (
                    <option key={month} value={month}>
                      {formatMonth(month)}
                    </option>
                  ))}
                </Select>
              </Field>
              <SalaryFields
                basic={newest?.basic}
                allowances={allowances
                  .filter((a) => a.isActive || newest?.allowances[a.id])
                  .map((a) => ({ ...a, amount: newest?.allowances[a.id] ?? 0 }))}
              />
            </>
          }
        />
        <LockSection
          title="Bank"
          {...part("bank")}
          grid
          view={
            <DescriptionList
              columns={2}
              items={[
                { label: "Bank", value: m.bank },
                { label: "IBAN", value: m.iban && formatIban(m.iban) },
              ]}
            />
          }
          fields={
            <>
              {seen("bank")}
              <BankFields r={m} />
            </>
          }
        />
        <LockSection
          title="Documents"
          closed={closed}
          onUnlock={unlock("documents")}
          onSave={saveStaffFilesAction.bind(null, id)}
          view={
            <Table
              label="Documents"
              testId="documents"
              rows={FILE_KINDS.map((kind) => ({ kind, f: files.find((x) => x.kind === kind) }))}
              rowId={(d) => d.kind}
              empty={null}
              columns={[
                { key: "kind", header: "Document", cell: (d) => FILE_LABEL[d.kind] },
                { key: "number", header: "Number", cell: (d) => d.f?.number },
                {
                  key: "expires",
                  header: "Expires",
                  cell: ({ kind, f }) => {
                    if (kind === "spouse_emirates_id") return !f && "If applicable";
                    const left = f?.expiresOn && leftText(day, f.expiresOn);
                    return (
                      f?.expiresOn && (
                        <span className="inline-flex flex-wrap items-center gap-x-3">
                          <DateText value={f.expiresOn} />
                          {left && <Badge role={left.role}>{left.text}</Badge>}
                        </span>
                      )
                    );
                  },
                },
                {
                  key: "open",
                  header: "File",
                  cell: ({ kind, f }) => f?.path && file(kind, `Open ${FILE_LABEL[kind]}`),
                },
              ]}
            />
          }
          fields={
            <>
              <Seen value={stamp(files)} />
              <FileFields files={files} />
            </>
          }
        />
      </div>
    </Page>
  );
}
