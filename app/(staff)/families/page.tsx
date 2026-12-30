import Link from "next/link";
import { notFound } from "next/navigation";
import { ActionForm } from "@/components/ActionForm";
import { Dialog } from "@/components/Dialog";
import { AnswerWindow, DeclineWindow } from "@/components/families/AnswerWindows";
import { LinkPending } from "@/components/LinkPending";
import { buttonVariants } from "@/components/ui/button";
import { DateText } from "@/components/ui/date-text";
import { Empty } from "@/components/ui/empty";
import { EmptyState } from "@/components/ui/empty-state";
import { InstitutionName } from "@/components/ui/institution-name";
import { Page } from "@/components/ui/page";
import { PageHeader } from "@/components/ui/page-header";
import { Table, type Column } from "@/components/ui/table";
import { Tabs } from "@/components/ui/tabs";
import { inviteAllAction } from "@/lib/actions/families";
import { requireUser } from "@/lib/auth";
import { institutionsFor, may } from "@/lib/authz";
import { today } from "@/lib/db/applications";
import {
  familiesOf,
  hasLogin,
  invitable,
  waitingChanges,
  type OfficeFamily,
  type WaitingChange,
} from "@/lib/db/families";
import { ABOUT, firstName } from "@/lib/families/labels";
import { formatClass, formatDate, formatGrade } from "@/lib/format";

const loginState = (f: OfficeFamily) => {
  if (!f.email) return "No email";
  if (hasLogin(f))
    return f.login!.lastSignedInAt ? `Signed in ${formatDate(today(f.login!.lastSignedInAt))}` : "Password chosen";
  if (f.login?.inviteQueuedAt) return "Invitation waiting to go out";
  return f.login?.invitedAt ? `Invited ${formatDate(today(f.login.invitedAt))}` : "Not invited";
};

/** A table whose last column holds a button. */
function ActionTable<R extends { id: string }>({
  label,
  columns,
  rows,
  action,
  empty,
  person,
  phone,
}: {
  phone?: "cards";
  label: string;
  columns: Column<R>[];
  rows: R[];
  action: (row: R) => React.ReactNode;
  empty: string;
  person: (row: R) => string;
}) {
  return (
    <Table
      label={label}
      testId="families"
      phone={phone}
      rows={rows}
      rowId={(r) => r.id}
      person={person}
      columns={[
        ...columns,
        {
          key: "action",
          header: "",
          type: "actions",
          cell: action,
        },
      ]}
      empty={<EmptyState centered>{empty}</EmptyState>}
    />
  );
}

/** P11: the families of the institutions the user works for, each once, and what they ask. */
export default async function FamiliesPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const user = await requireUser();
  if (!may(user, "family.manage")) notFound();
  const sp = await searchParams;
  const param = (name: string) => (typeof sp[name] === "string" ? sp[name] : undefined);
  const both = institutionsFor(user, "family.manage")?.length !== 1;
  const [families, requests] = await Promise.all([familiesOf(user), waitingChanges(user)]);
  // a link from the bell names its request alone, which is on the Requests tab
  const tab = param("tab") === "all" || param("tab") === "none" ? param("tab")! : "requests";
  const here = tab === "requests" ? "/families" : `/families?tab=${tab}`;
  const withParam = (name: string, value: string) => `${here}${tab === "requests" ? "?" : "&"}${name}=${value}`;
  const noLogin = families.filter((f) => !hasLogin(f));
  const invite = families.filter((f) => invitable(f)).length;
  const answering = requests.find((r) => r.id === param("answer"));
  const declining = requests.find((r) => r.id === param("decline"));
  const inviteLabel = `Invite all ${invite} who have no login`;

  const link = (href: string, text: string, name: string, primary = false) => (
    <Link
      prefetch={false}
      scroll={!primary}
      href={href}
      aria-label={`${text} ${name}`}
      className={`${buttonVariants({ variant: primary ? "primary" : "secondary", size: "sm" })} ${primary ? "" : "row-link"}`}
    >
      {text}
      <LinkPending />
    </Link>
  );

  const requestColumns: Column<WaitingChange>[] = [
    {
      key: "family",
      header: "Family",
      cell: (r) => (
        <>
          <strong>{r.contact ?? <Empty />}</strong>
          <span className="block text-muted-foreground">{r.children.map(firstName).join(", ")}</span>
        </>
      ),
    },
    { key: "about", header: "About", phone: "line", cell: (r) => ABOUT[r.about] },
    { key: "ask", header: "What they ask", phone: "pair", cell: (r) => <span className="break-words">{r.ask}</span> },
    { key: "sent", header: "Sent", phone: "end", type: "date", cell: (r) => <DateText value={today(r.askedAt)} /> },
  ];
  const familyColumns: Column<OfficeFamily>[] = [
    // a pupil from before the system may have no parent on record: a phone's entry is then named by the child
    {
      key: "family",
      header: "Family",
      cell: (f) => (
        <strong>
          {f.firstContact ?? (
            <>
              <span className="max-md:hidden">
                <Empty />
              </span>
              <span className="md:hidden">Family of {firstName(f.children[0]!.name)}</span>
            </>
          )}
        </strong>
      ),
    },
    {
      key: "children",
      header: "Children",
      phone: "line",
      cell: (f) => (
        <ul className="grid gap-1">
          {f.children.map((c) => (
            <li key={c.studentId} className="max-md:flex max-md:flex-wrap max-md:gap-x-3">
              {c.name}, {c.division ? formatClass(c.grade, c.division) : formatGrade(c.grade)}{" "}
              <InstitutionName name={c.institutionName} tone={c.tone} />
            </li>
          ))}
        </ul>
      ),
    },
    {
      key: "login",
      header: "Login",
      phone: "end",
      cell: (f) => <span className="max-md:text-muted-foreground">{loginState(f)}</span>,
    },
  ];

  return (
    <Page template="list" className="grid gap-4">
      <div>
        <PageHeader
          title="Families"
          count={families.length}
          meta={both && <p className="text-sm text-muted-foreground">Both institutions</p>}
          actions={
            invite > 0 && (
              <Link
                href={withParam("invite", "1")}
                prefetch={false}
                scroll={false}
                className={buttonVariants({ variant: "secondary" })}
              >
                {inviteLabel}
                <LinkPending />
              </Link>
            )
          }
        />
        <Tabs
          label="Families"
          className="mt-3"
          items={[
            { href: "/families", label: "Requests", count: requests.length, current: tab === "requests" },
            { href: "/families?tab=all", label: "All families", current: tab === "all" },
            { href: "/families?tab=none", label: "No login yet", count: noLogin.length, current: tab === "none" },
          ]}
        />
      </div>
      {tab === "requests" ? (
        <ActionTable
          label="Requests to answer"
          phone="cards"
          columns={requestColumns}
          rows={requests}
          action={(r) => link(`/families?answer=${r.id}`, "Answer", r.contact ?? "", true)}
          person={(r) => r.contact ?? r.children[0] ?? ""}
          empty="No request is waiting."
        />
      ) : (
        <ActionTable
          label={tab === "all" ? "All families" : "Families with no login yet"}
          columns={familyColumns}
          rows={tab === "all" ? families : noLogin}
          action={(f) => link(`/families/${f.id}`, "Open", f.firstContact ?? f.children[0]!.name)}
          person={(f) => f.firstContact ?? f.children[0]!.name}
          empty={tab === "all" ? "No family yet." : "Every family has a login."}
        />
      )}
      {answering && (
        <AnswerWindow
          request={answering}
          closeHref="/families"
          declineHref={`/families?decline=${answering.id}`}
          both={both}
        />
      )}
      {declining && <DeclineWindow request={declining} closeHref="/families" />}
      {param("invite") && invite > 0 && (
        <Dialog title={`${inviteLabel}?`} closeHref={here}>
          <ActionForm
            action={inviteAllAction}
            submit="Invite all"
            primary
            className="flex flex-col items-start gap-3 text-sm"
          >
            <p>
              {invite === 1 ? "1 family gets" : `${invite} families get`} an invitation by email. They go out about 40
              at a time.
            </p>
          </ActionForm>
        </Dialog>
      )}
    </Page>
  );
}
