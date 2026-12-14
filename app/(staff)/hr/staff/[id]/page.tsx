import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { ActionForm } from "@/components/ActionForm";
import { DialogForm } from "@/components/books/DialogForm";
import { Seen } from "@/components/books/Seen";
import { Dialog } from "@/components/Dialog";
import { ADVANCE_COLUMNS } from "@/components/hr/advances";
import { APPRAISAL_COLUMNS } from "@/components/hr/appraisals";
import { NewSalary } from "@/components/hr/NewSalary";
import { BankFields, FileFields, JobFields, PersonFields } from "@/components/hr/StaffFields";
import { WARNING_COLUMNS, WarningFields } from "@/components/hr/warnings";
import { LinkPending } from "@/components/LinkPending";
import { LockSection } from "@/components/LockSection";
import { RoleInstitutions } from "@/components/RoleInstitutions";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { DateField } from "@/components/ui/date-field";
import { DateText } from "@/components/ui/date-text";
import { DescriptionList } from "@/components/ui/description-list";
import { EmptyState } from "@/components/ui/empty-state";
import { Field } from "@/components/ui/field";
import { InstitutionName } from "@/components/ui/institution-name";
import { MetaList } from "@/components/ui/meta-list";
import { Page } from "@/components/ui/page";
import { PageHeader } from "@/components/ui/page-header";
import { Section } from "@/components/ui/section";
import { Select } from "@/components/ui/select";
import { STATUS_ROLE } from "@/components/ui/status-roles";
import { ROW_LINK, Table } from "@/components/ui/table";
import { Tag } from "@/components/ui/tag";
import {
  makeActiveAgainAction,
  removeStaffAction,
  saveSalaryAction,
  saveStaffAction,
  saveStaffFilesAction,
  saveStaffLoginAction,
  saveWarningsAction,
  takeBackLeavingAction,
} from "@/lib/actions/hr";
import { unlockAction } from "@/lib/actions/unlock";
import { requireUser } from "@/lib/auth";
import { authorize, institutionsFor, ROLE_LABEL } from "@/lib/authz";
import { stamp } from "@/lib/books/seen";
import { today } from "@/lib/db/applications";
import { appraisalsOf, warningsOf } from "@/lib/db/hr/appraisals";
import { holidaysOf, leavesOf } from "@/lib/db/hr/leave";
import { advancesOf, lastSalaryOf, personSlips } from "@/lib/db/hr/salaries";
import { loginOf, sectionOf, staffRecord } from "@/lib/db/hr/staff";
import { formatIban, formatMonth, formatPhone } from "@/lib/format";
import { periodText } from "@/lib/hr/appraisal";
import { leftText } from "@/lib/hr/expiry";
import { daysText, leaveTotals, schoolYear } from "@/lib/hr/days";
import { CONTRACT_TYPE, FILE_KINDS, FILE_LABEL, GENDER, LEAVING_REASON } from "@/lib/hr/labels";
import type { StaffSection } from "@/lib/validators/hr";
import { GRANT_ROLES } from "@/lib/validators/masters";
import { warningsStamp } from "@/lib/workflows/hr/warnings";

/** H3, a staff profile: everything about one person, each part read-only behind its own switch. */
export default async function StaffProfilePage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ dialog?: string | string[] }>;
}) {
  const [{ id }, { dialog }] = await Promise.all([params, searchParams]);
  const user = await requireUser();
  const r = z.uuid().safeParse(id).success ? await staffRecord(id) : null;
  if (!r || !authorize(user, "hr.read", r.member).ok) notFound();
  const { member: m, lists, salaries, files } = r;
  const day = today();
  const closed = !authorize(user, "hr.manage", m).ok;
  const active = !m.lastDay || m.lastDay >= day;
  const here = `/hr/staff/${id}`;
  const year = schoolYear(day);
  const [login, leaves, holidays, advances, slips, last, appraisals, warnings] = await Promise.all([
    loginOf(m.userId),
    leavesOf(id, year),
    holidaysOf(m.institutionId, year),
    advancesOf([id]),
    personSlips(id),
    lastSalaryOf(m, day),
    appraisalsOf(id),
    warningsOf(id),
  ]);
  const leave = leaveTotals(leaves, year, holidays);
  const manages = institutionsFor(user, "staff.manage"); // null: every institution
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
      aria-label={label}
    >
      Open
    </a>
  );

  const current = salaries.find((s) => s.month <= day.slice(0, 7));
  const allowances = lists.filter((l) => l.kind === "allowance");
  const paid = allowances.filter((a) => salaries.some((s) => s.allowances[a.id]));

  return (
    <Page template="record" className="grid gap-5">
      <PageHeader
        title={m.fullName}
        breadcrumb={[{ label: "Staff", href: `/hr/staff?institution=${m.institutionId}` }, { label: m.fullName }]}
        status={
          <Badge role={active ? STATUS_ROLE.active : STATUS_ROLE.withdrawn}>{active ? "Active" : "Inactive"}</Badge>
        }
        meta={
          <MetaList>
            <InstitutionName name={r.institutionName} />
            {m.lastDay && (
              <>
                Last working day <DateText value={m.lastDay} />
              </>
            )}
            {m.leavingReason && LEAVING_REASON[m.leavingReason]}
          </MetaList>
        }
        actions={
          <div className="flex flex-wrap gap-2">
            {last && (
              <Link href={`${here}/last-salary`} className={buttonVariants({ variant: "secondary" })}>
                Last salary
                <LinkPending />
              </Link>
            )}
            {!closed &&
              (active && m.lastDay ? (
                !last?.run && (
                  <ActionForm action={takeBackLeavingAction.bind(null, id)} submit="Take back the leaving" />
                )
              ) : (
                <Link
                  href={`${here}?dialog=${active ? "remove" : "active"}`}
                  scroll={false}
                  className={buttonVariants({ variant: "secondary" })}
                >
                  {active ? "Remove staff member" : "Make active again"}
                  <LinkPending />
                </Link>
              ))}
          </div>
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
              <NewSalary salaries={salaries} lists={lists} joinedOn={m.joinedOn!} today={day} />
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
          title="Login and roles"
          closed={!active || login.superAdmin || !authorize(user, "staff.manage", m).ok}
          onUnlock={unlock("login")}
          onSave={saveStaffLoginAction.bind(null, id)}
          view={
            login.superAdmin ? (
              <p className="text-sm">Super Admin, all institutions</p>
            ) : (
              <DescriptionList
                inline
                items={login.places.map((p) => ({
                  label: p.name,
                  value: p.held.map((role) => ROLE_LABEL[role]).join(", ") || "none",
                }))}
              />
            )
          }
          fields={
            <>
              <RoleInstitutions
                roles={GRANT_ROLES.map((role) => [role, ROLE_LABEL[role]])}
                lines={login.places.filter((p) => !manages || manages.includes(p.id))}
              />
              <p className="text-sm text-muted-foreground">
                {m.userId
                  ? "Without a role there is no login."
                  : m.email
                    ? `The first role sends an invitation to ${m.email}.`
                    : "A login needs an email. Add it under Person first."}{" "}
                The job title gives no role.
              </p>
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
        <Section
          title="Appraisals"
          actions={
            <Link
              href={`/hr/appraisals?institution=${m.institutionId}`}
              className={buttonVariants({ variant: "secondary", size: "sm" })}
            >
              All appraisals
              <LinkPending />
            </Link>
          }
        >
          <Table
            label="Appraisals"
            testId="appraisals"
            rows={appraisals}
            rowId={(a) => a.id}
            empty={<EmptyState>None.</EmptyState>}
            columns={[
              APPRAISAL_COLUMNS.period,
              APPRAISAL_COLUMNS.state,
              APPRAISAL_COLUMNS.average,
              {
                key: "open",
                header: "",
                type: "actions",
                cell: (a) =>
                  a.state !== "to_fill" && (
                    <Link
                      href={`/hr/appraisals/${a.id}`}
                      prefetch={false}
                      className={ROW_LINK}
                      aria-label={`Open the appraisal for ${periodText(a.from, a.to)}`}
                    >
                      Open
                    </Link>
                  ),
              },
            ]}
          />
        </Section>
        <LockSection
          title="Warnings"
          closed={closed}
          onUnlock={unlock("warnings")}
          onSave={saveWarningsAction.bind(null, id)}
          view={
            <Table
              label="Warnings"
              testId="warnings"
              rows={warnings}
              rowId={(w) => w.id}
              empty={<EmptyState>None.</EmptyState>}
              columns={WARNING_COLUMNS}
            />
          }
          fields={
            <>
              <Seen value={warningsStamp(warnings)} />
              <WarningFields warnings={warnings} today={day} />
            </>
          }
        />
        <Section
          title={`Leave, ${formatMonth(year.from)} to ${formatMonth(year.to)}`}
          actions={
            <Link
              href={`/hr/leave?${new URLSearchParams({ institution: m.institutionId, person: id, from: year.from.slice(0, 7) })}`}
              className={buttonVariants({ variant: "secondary", size: "sm" })}
            >
              All leave
              <LinkPending />
            </Link>
          }
        >
          <DescriptionList
            inline
            items={[
              { label: "Days off", value: daysText(leave.off) },
              { label: "Paid", value: daysText(leave.paid) },
              { label: "Unpaid", value: daysText(leave.unpaid) },
              ...(leave.open ? [{ label: "To verify", value: daysText(leave.open) }] : []),
            ]}
          />
        </Section>
        <Section title="Advances">
          <Table
            label="Advances"
            testId="person-advances"
            rows={advances}
            rowId={(a) => a.id}
            columns={ADVANCE_COLUMNS.filter((c) => c.key !== "added")}
            empty={<EmptyState>No advance.</EmptyState>}
          />
        </Section>
        <Section title="Salary slips">
          <Table
            label="Salary slips"
            testId="person-slips"
            rows={slips}
            rowId={(s) => s.lineId}
            columns={[
              { key: "month", header: "Month", type: "date", cell: (s) => formatMonth(s.month) },
              { key: "net", header: "Received", type: "fils", cell: (s) => s.net },
              { key: "paid", header: "Paid", type: "date", cell: (s) => (s.paidOn ? <DateText value={s.paidOn} /> : "Not paid yet") }, // prettier-ignore
              {
                key: "open",
                header: "",
                type: "actions",
                cell: (s) => (
                  <a
                    href={`/api/salary-slips/${s.lineId}`}
                    target="_blank"
                    rel="noreferrer"
                    className={ROW_LINK}
                    aria-label={`Open the slip of ${formatMonth(s.month)}`}
                  >
                    Open
                  </a>
                ),
              },
            ]}
            empty={<EmptyState>No month is finalized yet.</EmptyState>}
          />
        </Section>
      </div>
      {!closed && dialog === "remove" && active && !m.lastDay && (
        <Dialog title={`Remove ${m.fullName}?`} closeHref={here} closeButton={false}>
          <DialogForm action={removeStaffAction.bind(null, id)} submit="Remove staff member" closeHref={here}>
            <Field label="Last working day" required>
              <DateField name="lastDay" required />
            </Field>
            <Field label="Reason" required>
              <Select name="reason" defaultValue="" required>
                <option value="">Choose</option>
                {Object.entries(LEAVING_REASON).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </Select>
            </Field>
            <div className="grid gap-2 text-sm">
              <p className="font-semibold">After that day, Raiz</p>
              <ul className="grid list-disc gap-1 pl-5">
                <li>moves them to Inactive and ends their login, if they have one;</li>
                <li>takes them off any class-teacher place;</li>
                <li>takes them out of the month&apos;s draft: their last salary is worked out on its own.</li>
              </ul>
              <p className="text-muted-foreground">
                Stays for good: their record, documents, leave and salary slips. Until the last working day the leaving
                can be taken back.
              </p>
            </div>
          </DialogForm>
        </Dialog>
      )}
      {!closed && dialog === "active" && !active && (
        <Dialog title={`Make ${m.fullName} active again?`} closeHref={here} closeButton={false}>
          <DialogForm action={makeActiveAgainAction.bind(null, id)} submit="Make active again" closeHref={here}>
            <Field label="New joining date" required>
              <DateField name="joinedOn" required />
            </Field>
            <p className="text-sm text-muted-foreground">
              The same record goes on, so the history stays together. An admin gives the login its roles again.
            </p>
          </DialogForm>
        </Dialog>
      )}
    </Page>
  );
}
