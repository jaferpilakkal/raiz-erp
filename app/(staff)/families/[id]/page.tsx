import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { ActionForm } from "@/components/ActionForm";
import { Dialog } from "@/components/Dialog";
import { AddChild } from "@/components/families/AddChild";
import { LinkPending } from "@/components/LinkPending";
import { LockSection } from "@/components/LockSection";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { DateText } from "@/components/ui/date-text";
import { DescriptionList } from "@/components/ui/description-list";
import { EmptyState } from "@/components/ui/empty-state";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { InstitutionName } from "@/components/ui/institution-name";
import { Page } from "@/components/ui/page";
import { PageHeader } from "@/components/ui/page-header";
import { Section } from "@/components/ui/section";
import { STATUS_ROLE } from "@/components/ui/status-roles";
import { ROW_LINK, Table } from "@/components/ui/table";
import { saveLoginAction, sendInvitationAction } from "@/lib/actions/families";
import { unlockAction } from "@/lib/actions/unlock";
import { requireUser } from "@/lib/auth";
import { STATUS_LABEL } from "@/lib/applications/labels";
import { authorize, may } from "@/lib/authz";
import { today } from "@/lib/db/applications";
import { familiesOf, familyEmails } from "@/lib/db/families";
import { formatClass, formatGrade } from "@/lib/format";

/** P11: one family's record. Its parents and home are changed on a child's page. */
export default async function FamilyPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const user = await requireUser();
  const { id } = await params;
  if (!may(user, "family.manage") || !z.uuid().safeParse(id).success) notFound();
  const [f] = await familiesOf(user, [id]);
  if (!f) notFound();
  const emails = await familyEmails(id);
  const adding = (await searchParams).add !== undefined;
  const here = `/families/${id}`;
  // a pupil from before the system may have no parent on record
  const title = f.firstContact ? `${f.firstContact}’s family` : `Family of ${f.children[0]!.name}`;
  const contact = f.father?.fullName === f.firstContact && f.father ? "father" : "mother";

  return (
    <Page template="record" className="grid gap-6">
      <PageHeader title={title} breadcrumb={[{ label: "Families", href: "/families?tab=all" }, { label: title }]} />
      <div className="grid items-start gap-6 lg:grid-cols-2">
        <div className="grid min-w-0 gap-3">
          <LockSection
            title="Login"
            onUnlock={unlockAction.bind(null, "family", "login", id)}
            onSave={saveLoginAction.bind(null, id)}
            view={
              <DescriptionList
                inline
                items={[
                  { label: "Login", value: f.email ?? "No login yet" },
                  { label: "First contact", value: f.firstContact && `${f.firstContact}, ${contact}` },
                  {
                    label: "Last signed in",
                    value: f.login?.lastSignedInAt && <DateText value={today(f.login.lastSignedInAt)} />,
                  },
                ]}
              />
            }
            fields={
              <>
                <input type="hidden" name="version" value={f.version} />
                <Field
                  label="Login email"
                  required
                  hint="A new address is invited, and the old one can sign in no more."
                >
                  <Input name="email" type="email" defaultValue={f.email ?? ""} required />
                </Field>
              </>
            }
          />
          <div className="flex flex-wrap items-start gap-2">
            <ActionForm action={sendInvitationAction.bind(null, id)} submit="Send a new invitation" />
            <Link
              href={`${here}?add=1`}
              prefetch={false}
              scroll={false}
              className={buttonVariants({ variant: "secondary" })}
            >
              Add a child
              <LinkPending />
            </Link>
          </div>
        </div>
        <Table
          label="Children"
          testId="children"
          phone="list"
          person={(c) => c.name}
          rows={f.children}
          rowId={(c) => c.studentId}
          columns={[
            {
              key: "child",
              header: "Child",
              cell: (c) =>
                authorize(user, "student.unlock.details", { institutionId: c.institutionId }).ok ? (
                  <Link
                    href={`/students?${new URLSearchParams({ open: c.enrolmentId, from: here })}#student`}
                    className={ROW_LINK}
                  >
                    {c.name}
                  </Link>
                ) : (
                  c.name
                ),
            },
            {
              key: "class",
              header: "Class",
              phone: "line",
              cell: (c) => (
                <>
                  {c.division ? formatClass(c.grade, c.division) : formatGrade(c.grade)}
                  {c.status === "withdrawn" && (
                    <>
                      {" "}
                      <Badge role={STATUS_ROLE.withdrawn}>{STATUS_LABEL.withdrawn}</Badge>
                    </>
                  )}
                  <span className="block">
                    <InstitutionName name={c.institutionName} tone={c.tone} />
                  </span>
                </>
              ),
            },
          ]}
          empty={<EmptyState>No child.</EmptyState>}
        />
      </div>
      <Section title="Emails sent">
        <Table
          label="Emails sent"
          testId="family-emails"
          phone="list"
          rows={emails}
          rowId={(e) => e.key}
          columns={[
            { key: "date", header: "Date", phone: "line", type: "date", cell: (e) => <DateText value={today(e.at)} /> },
            { key: "what", header: "What", phone: "title", cell: (e) => e.what },
            {
              key: "state",
              header: "State",
              type: "status",
              cell: (e) => (
                <div className="grid justify-items-start gap-1">
                  <Badge role={e.sent ? "success" : "danger"}>{e.sent ? "Sent" : "Failed"}</Badge>
                  {e.sent && e.failed.length > 0 && (
                    <span className="text-muted-foreground">Not to {e.failed.join(", ")}</span>
                  )}
                </div>
              ),
            },
          ]}
          empty={<EmptyState>No email has been sent to this family yet.</EmptyState>}
        />
      </Section>
      {adding && (
        <Dialog title="Add a child" closeHref={here}>
          <AddChild familyId={id} />
        </Dialog>
      )}
    </Page>
  );
}
