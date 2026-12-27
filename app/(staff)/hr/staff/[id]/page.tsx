import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { ActionForm } from "@/components/ActionForm";
import { DialogForm } from "@/components/books/DialogForm";
import { Seen } from "@/components/books/Seen";
import { Dialog } from "@/components/Dialog";
import { ADVANCE_COLUMNS } from "@/components/hr/advances";
import { APPRAISAL_COLUMNS } from "@/components/hr/appraisals";
import { LeavingFields } from "@/components/hr/LeavingFields";
import { NewSalary } from "@/components/hr/NewSalary";
import { BankFields, EarlierFields, FileFields, JobFields, PersonFields } from "@/components/hr/StaffFields";
import { BankView, FilesView, PersonView } from "@/components/hr/StaffViews";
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
import { STATUS_ROLE } from "@/components/ui/status-roles";
import { ROW_LINK, Table } from "@/components/ui/table";
import { Tag } from "@/components/ui/tag";
import {
  makeActiveAgainAction,
  removeStaffAction,
  saveSalaryAction,
  saveStaffAction,
  saveStaffFilesAction,
  inviteToLoginAction,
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
import { filesIn, loginOf, sectionOf, staffRecord, type Employment } from "@/lib/db/hr/staff";
import { hrYears } from "@/lib/db/hr/years";
import { formatDate, formatMonth } from "@/lib/format";
import { periodText } from "@/lib/hr/appraisal";
import { daysText, employmentOn, leaveTotals } from "@/lib/hr/days";
import { CONTRACT_TYPE, FILES_OF, LEAVING_REASON, type FilesOf } from "@/lib/hr/labels";
import type { StaffSection } from "@/lib/validators/hr";
import { GRANT_ROLES } from "@/lib/validators/masters";
import { warningsStamp } from "@/lib/workflows/hr/warnings";

/** H3, a staff profile: the person, then one employment, each part read-only behind its own switch. */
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
  const { member: m, lists, salaries, files, employments } = r;
  const own = employments.find((e) => e.id === id)!;
  if (own.beforeRaiz) notFound(); // only its dates are kept, as a line on the next one
  const day = today();
  const closed = !authorize(user, "hr.manage", m).ok;
  // what is the person's own is corrected by the HR that employs them now
  const now = employmentOn(employments, day)!;
  const personClosed = !authorize(user, "hr.manage", now).ok;
  const goneOn = employments.findLast((e) => e.joinedOn > m.joinedOn!); // the one after this
  const earlier = employments.filter((e) => e.joinedOn < m.joinedOn!);
  const active = !m.lastDay || m.lastDay >= day;
  const here = `/hr/staff/${id}`;
  const { now: year } = await hrYears(m.institutionId, day);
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
  const part = (section: StaffSection) => ({
    closed: section === "job" ? closed : personClosed,
    onUnlock: unlock(section),
    onSave: saveStaffAction.bind(null, id, section),
  });
  const papers = (of: FilesOf) => ({
    closed: of === "person" ? personClosed : closed,
    onUnlock: unlock(of === "person" ? "documents" : "work_documents"),
    onSave: saveStaffFilesAction.bind(null, id, of),
    view: <FilesView files={files} part={of} day={day} file={file} />,
    fields: (
      <>
        <Seen value={stamp(filesIn(files, of))} />
        <FileFields files={files} kinds={FILES_OF[of]} />
      </>
    ),
  });
  const seen = (section: StaffSection) => <Seen value={stamp(sectionOf(m, section))} />;

  const current = salaries.find((s) => s.month <= day.slice(0, 7));
  const allowances = lists.filter((l) => l.kind === "allowance");
  const paid = allowances.filter((a) => salaries.some((s) => s.allowances[a.id]));
  const others = login.places.filter((p) => p.id !== m.institutionId);
  // back here only while nobody employs them, from the last employment they had here
  const comesBack =
    employments.every((e) => e.lastDay && e.lastDay < day) &&
    employments.find((e) => e.institutionId === m.institutionId)?.id === id;
  const complete = !!m.jobTitleId && salaries.length > 0;

  return (
    <Page template="record" className="grid gap-5">
      <PageHeader
        title={m.fullName}
        person={m.fullName}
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
            {goneOn && `${goneOn.institutionName} since ${formatDate(goneOn.joinedOn)}`}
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
              (active && m.lastDay
                ? !last?.run && (
                    <ActionForm action={takeBackLeavingAction.bind(null, id)} submit="Take back the leaving" />
                  )
                : (active ? complete : comesBack) && (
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
      <h2 className="text-lg font-semibold">Person, one for both institutions</h2>
      <div className="grid gap-x-8 gap-y-6 lg:grid-cols-2">
        <LockSection
          title="Person"
          {...part("person")}
          grid
          view={
            <>
              <PersonView m={m} file={file} />
              <p className="mt-3 text-sm text-muted-foreground">
                Kept once for the person, in both institutions. The HR that employs them may correct it.
              </p>
            </>
          }
          fields={
            <>
              {seen("person")}
              <PersonFields r={m} />
            </>
          }
        />
        <LockSection title="Their documents" {...papers("person")} />
        <LockSection
          title="Bank"
          fold
          summary={m.bank ?? "Nothing entered"}
          {...part("bank")}
          grid
          view={<BankView m={m} />}
          fields={
            <>
              {seen("bank")}
              <BankFields r={m} />
            </>
          }
        />
        <div className="min-w-0">
          <LockSection
            title="Login and roles"
            fold
            summary={(m.userId && m.email) || "No login"}
            closed={now.id !== id || !active || login.superAdmin || !authorize(user, "staff.manage", m).ok}
            onUnlock={unlock("login")}
            onSave={saveStaffLoginAction.bind(null, id)}
            view={
              login.superAdmin ? (
                <p className="text-sm">Super Admin, all institutions</p>
              ) : (
                <DescriptionList
                  inline
                  items={[
                    { label: "Login", value: m.userId ? m.email : "none" },
                    ...login.places.map((p) => ({
                      label: p.name,
                      value: p.held.map((role) => ROLE_LABEL[role]).join(", ") || "none",
                    })),
                  ]}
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
                    ? "Without a role the login opens only My page."
                    : m.email
                      ? `The first role sends an invitation to ${m.email}.`
                      : "A login needs an email. Add it under Person first."}{" "}
                  The job title gives no role.
                </p>
              </>
            }
          />
          {!m.userId && active && now.id === id && authorize(user, "hr.manage", m).ok && (
            <div className="mt-3">
              <ActionForm action={inviteToLoginAction.bind(null, id)} submit="Invite to a login">
                <p className="w-full text-muted-foreground">
                  {m.email
                    ? `For somebody without a role: an invitation goes to ${m.email}, and the login opens only My page. A role given later opens their work too.`
                    : "A login needs an email. Add it under Person first."}
                </p>
              </ActionForm>
            </div>
          )}
        </div>
      </div>
      <h2 className="text-lg font-semibold">
        Employment at {r.institutionName}, since <DateText value={m.joinedOn} />
      </h2>
      <div className="grid gap-x-8 gap-y-6 lg:grid-cols-2">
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
              <JobFields r={m} lists={lists} />
              <EarlierFields institutions={login.places} />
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
              empty={<EmptyState>No salary yet.</EmptyState>}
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
                { key: "basic", header: "Basic", phone: "tile", type: "money", cell: (s) => s.basic },
                ...paid.map((a) => ({
                  key: a.id,
                  header: a.name,
                  phone: "tile" as const,
                  type: "money" as const,
                  cell: (s: (typeof salaries)[number]) => s.allowances[a.id] ?? 0,
                })),
                { key: "total", header: "Total", phone: "tile", type: "money", cell: (s) => s.total },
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
        <LockSection title="Documents of this employment" {...papers("employment")} />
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
          title={`Leave, ${formatMonth(year.startDate)} to ${formatMonth(year.endDate)}`}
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
              { key: "net", header: "Net pay", phone: "end", type: "fils", cell: (s) => s.net },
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
      {earlier.length > 0 && (
        <Section title="Earlier employments">
          <Earlier rows={earlier} all={employments} opens={(e) => !e.beforeRaiz && authorize(user, "hr.read", e).ok} />
        </Section>
      )}
      {!closed && dialog === "remove" && active && !m.lastDay && complete && (
        <Dialog title={`Remove ${m.fullName}?`} closeHref={here} closeButton={false}>
          <DialogForm action={removeStaffAction.bind(null, id)} submit="Remove staff member" closeHref={here}>
            <LeavingFields
              other={others.length === 1 ? others[0] : undefined}
              mayKeep={!login.superAdmin && authorize(user, "staff.manage", m).ok}
            />
          </DialogForm>
        </Dialog>
      )}
      {!closed && dialog === "active" && comesBack && (
        <Dialog title={`Make ${m.fullName} active again?`} closeHref={here} closeButton={false}>
          <DialogForm action={makeActiveAgainAction.bind(null, id)} submit="Make active again" closeHref={here}>
            <Field label="New joining date" required>
              <DateField name="joinedOn" required />
            </Field>
            <p className="text-sm text-muted-foreground">
              A new employment of the same person, with the job and salary they left with. The old one keeps its
              history, under Earlier employments. An admin gives the login its roles again.
            </p>
          </DialogForm>
        </Dialog>
      )}
    </Page>
  );
}

/** The employments before this one (H3): its own HR and the super admin open one kept in Raiz; others see the line. */
function Earlier({ rows, all, opens }: { rows: Employment[]; all: Employment[]; opens: (e: Employment) => boolean }) {
  return (
    <Table
      label="Earlier employments"
      testId="earlier"
      rows={rows}
      rowId={(e) => e.id}
      empty={null}
      columns={[
        {
          key: "at",
          header: "Institution",
          cell: (e) => <InstitutionName name={e.institutionName} tone={e.institutionTone} />,
        },
        {
          key: "dates",
          header: "Dates",
          cell: (e) => (
            <>
              <DateText value={e.joinedOn} /> to <DateText value={e.lastDay} />
            </>
          ),
        },
        {
          key: "why",
          header: "Ended",
          cell: (e) => {
            const next = all.findLast((n) => n.joinedOn > e.joinedOn);
            return e.reason === "moved" && next
              ? `Moved to ${next.institutionName}`
              : e.reason && LEAVING_REASON[e.reason];
          },
        },
        {
          key: "open",
          header: "",
          type: "actions",
          cell: (e) =>
            opens(e) && (
              <Link
                href={`/hr/staff/${e.id}`}
                prefetch={false}
                className={ROW_LINK}
                aria-label={`Open the employment at ${e.institutionName} from ${formatDate(e.joinedOn)}`}
              >
                Open
              </Link>
            ),
        },
      ]}
    />
  );
}
