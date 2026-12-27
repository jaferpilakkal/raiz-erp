import { Plus, UserMinus, UserPlus, UsersRound, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { BooksHeader } from "@/components/books/BooksHeader";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { DateText } from "@/components/ui/date-text";
import { EmptyState } from "@/components/ui/empty-state";
import { Figure, Figures, PAIRS } from "@/components/ui/figures";
import { MetaList } from "@/components/ui/meta-list";
import { Money } from "@/components/ui/money";
import { Page } from "@/components/ui/page";
import { Section } from "@/components/ui/section";
import { ROW_LINK, Table } from "@/components/ui/table";
import { requireUser } from "@/lib/auth";
import { authorize } from "@/lib/authz";
import { today } from "@/lib/db/applications";
import { hrDashboard } from "@/lib/db/hr/dashboard";
import { hrScope } from "@/lib/db/hr/scope";
import { formatMonth } from "@/lib/format";

/** H1, HR's home page. Each line of Needs action goes once its cause is gone, not when it is read. */
export default async function HrPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const user = await requireUser();
  const sp = await searchParams;
  const scope = await hrScope(user, typeof sp.institution === "string" ? sp.institution : undefined);
  if (!scope) notFound();
  const { all, one } = scope;
  const d = await hrDashboard(one.id, today());
  const manages = authorize(user, "hr.manage", { institutionId: one.id }).ok;
  const enters = authorize(user, "leave.enter", { institutionId: one.id }).ok;
  const { salaries: s } = d;
  const month = formatMonth(s.month);
  const who = (label: string, icon: LucideIcon, testId: string, people: typeof d.joined) => (
    <Figure icon={icon} label={label} value={people.length} testId={testId}>
      <ul className="text-sm">
        {people.map((p) => (
          <li key={p.id}>
            <Link href={`/hr/staff/${p.id}`} prefetch={false} className={ROW_LINK}>
              {p.name}
            </Link>{" "}
            <span className="text-muted-foreground">
              <DateText value={p.on} />
            </span>
          </li>
        ))}
      </ul>
    </Figure>
  );

  return (
    <Page template="dashboard">
      <BooksHeader
        title="HR dashboard"
        all={all}
        one={one}
        actions={
          <>
            {enters && (
              <Link
                href={`/hr/leave?institution=${one.id}&leave=add`}
                className={buttonVariants({ variant: "secondary" })}
              >
                <Plus aria-hidden="true" />
                Add leave
              </Link>
            )}
            {manages && (
              <Link href={`/hr/staff/new?institution=${one.id}`} className={buttonVariants()}>
                <Plus aria-hidden="true" />
                Add staff
              </Link>
            )}
          </>
        }
      />
      <div className="grid gap-8 max-md:gap-6">
        <div className="grid items-start gap-x-8 gap-y-6 lg:grid-cols-3">
          <Section title="Needs action" className="lg:col-span-2">
            <Table
              label="Needs action"
              testId="needs-action"
              phone="list"
              rows={d.needs}
              rowId={(n) => n.key}
              empty={<EmptyState>Nothing waits for you.</EmptyState>}
              columns={[
                {
                  key: "when",
                  header: "When",
                  phone: "end",
                  type: "status",
                  cell: (n) => <Badge role={n.role}>{n.tag}</Badge>,
                },
                { key: "what", header: "What", phone: "title", cell: (n) => n.text },
                {
                  key: "link",
                  header: "",
                  cell: (n) => (
                    <Link
                      href={n.href}
                      prefetch={false}
                      className={`${ROW_LINK} whitespace-nowrap`}
                      aria-label={`${n.link}: ${n.text}`}
                    >
                      {n.link}
                    </Link>
                  ),
                },
              ]}
            />
          </Section>
          <div className="grid gap-6">
            <Section title="Away today">
              <Table
                label="Away today"
                testId="away-today"
                phone="list"
                rows={d.away}
                rowId={(l) => l.id}
                person={(l) => l.name}
                empty={<EmptyState>Nobody is away.</EmptyState>}
                columns={[
                  {
                    key: "who",
                    header: "Who",
                    cell: (l) => (
                      <>
                        {l.name}
                        <MetaList>{l.jobTitle}</MetaList>
                      </>
                    ),
                  },
                  {
                    key: "state",
                    header: "Leave",
                    type: "status",
                    cell: (l) =>
                      l.decision === null ? (
                        <Badge role="warning">To verify</Badge>
                      ) : (
                        <Badge role="neutral">{l.decision === "unpaid" ? "Unpaid" : "Paid"}</Badge>
                      ),
                  },
                ]}
              />
            </Section>
            <Section
              title={`Salaries of ${month}`}
              testId="month-salaries"
              actions={
                <Link
                  href={`/hr/salaries?institution=${one.id}&month=${s.month}`}
                  prefetch={false}
                  className={buttonVariants({ variant: "link" })}
                  aria-label={`Open the salaries of ${month}`}
                >
                  Open
                </Link>
              }
            >
              <dl className={PAIRS}>
                <dt>State</dt>
                <dd>
                  <Badge role={s.run ? (s.run.paidOn ? "success" : "warning") : "neutral"}>
                    {s.run ? (s.run.paidOn ? "Paid" : "Not paid") : "Draft"}
                  </Badge>
                </dd>
                <dt>People in it</dt>
                <dd>{s.people}</dd>
                <dt>Advances to take back</dt>
                <dd>
                  <Money fils bare value={s.advances} />
                </dd>
              </dl>
              {s.before && (
                <p className="pt-3 text-xs text-muted-foreground">
                  {formatMonth(s.before.month)}: <Money fils value={s.before.net} />
                  {s.before.paidOn ? (
                    <>
                      , paid on <DateText value={s.before.paidOn} />
                    </>
                  ) : (
                    ", not paid yet"
                  )}
                </p>
              )}
            </Section>
          </div>
        </div>
        <Section bare title="Staff">
          <Figures>
            <Figure icon={UsersRound} label="Active staff" value={d.active} testId="active-staff">
              <MetaList>{d.departments.map(([name, n]) => `${name} ${n}`)}</MetaList>
            </Figure>
            {who("Joined this month", UserPlus, "joined", d.joined)}
            {who("Left this month", UserMinus, "left", d.left)}
          </Figures>
        </Section>
      </div>
    </Page>
  );
}
