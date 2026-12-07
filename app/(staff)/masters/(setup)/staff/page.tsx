import { asc } from "drizzle-orm";
import Link from "next/link";
import { ActionForm } from "@/components/ActionForm";
import { LinkPending } from "@/components/LinkPending";
import { LockSection } from "@/components/LockSection";
import { RoleInstitutions } from "@/components/RoleInstitutions";
import { DescriptionList } from "@/components/ui/description-list";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { NameList } from "@/components/ui/name-list";
import { Section } from "@/components/ui/section";
import { ROW_LINK, Table } from "@/components/ui/table";
import { inviteStaffAction } from "@/lib/actions/auth";
import { saveStaffAccessAction } from "@/lib/actions/masters";
import { unlockAction } from "@/lib/actions/unlock";
import { ROLE_LABEL, type Role } from "@/lib/authz";
import { db } from "@/lib/db/client";
import { institution, staffAccess, userProfile } from "@/lib/db/schema";

const ROLES = Object.entries(ROLE_LABEL);

/** Screen 1, staff access: one role per person; officers and coordinators work in the institutions ticked here. */
export default async function StaffAccessPage({ searchParams }: { searchParams: Promise<{ user?: string }> }) {
  const { user } = await searchParams;
  const [staff, insts, access] = await Promise.all([
    db().select().from(userProfile).orderBy(asc(userProfile.fullName)),
    db().select().from(institution).orderBy(asc(institution.name)),
    db().select().from(staffAccess),
  ]);
  // one role per person on this screen for now: Super Admin, else the role of their first grant
  const roleOf = (u: (typeof staff)[number]): Role =>
    u.role === "super_admin" ? "super_admin" : (access.find((a) => a.userId === u.userId)?.role ?? "admission_officer");
  const worksIn = (u: (typeof staff)[number]) =>
    roleOf(u) === "super_admin"
      ? insts
      : insts.filter((i) => access.some((a) => a.userId === u.userId && a.institutionId === i.id));
  const sel = staff.find((s) => s.userId === user) ?? staff[0];
  const boxesFor = (checked: (id: string) => boolean, name: (id: string) => string, value: (id: string) => string) =>
    insts.map((i) => ({
      id: i.id,
      label: i.name,
      name: name(i.id),
      value: value(i.id),
      defaultChecked: checked(i.id),
    }));
  const institutionsOf = (s: (typeof staff)[number]) =>
    roleOf(s) === "super_admin" ? (
      "All institutions"
    ) : (
      <NameList names={worksIn(s).map((i) => i.name)} noun="institution" />
    );

  return (
    <>
      <Section title="Staff access">
        <Table
          label="Staff access"
          rows={staff}
          rowId={(s) => s.userId}
          empty={null}
          columns={[
            {
              key: "staff",
              header: "Staff",
              cell: (s) => (
                <Link
                  prefetch={false}
                  href={`?user=${s.userId}`}
                  aria-current={s.userId === sel?.userId ? "true" : undefined}
                  className={ROW_LINK}
                >
                  {s.fullName}
                  <LinkPending />
                </Link>
              ),
            },
            { key: "role", header: "Role", cell: (s) => ROLE_LABEL[roleOf(s)] },
            { key: "institutions", header: "Institutions", cell: institutionsOf },
          ]}
        />
      </Section>

      {sel && (
        <LockSection
          key={sel.userId}
          title={sel.fullName}
          grid
          onUnlock={unlockAction.bind(null, "masters", "staff_access", sel.userId)}
          onSave={saveStaffAccessAction.bind(null, sel.userId)}
          view={
            <DescriptionList
              inline
              items={[
                { label: "Role", value: ROLE_LABEL[roleOf(sel)] },
                { label: "Institutions", value: institutionsOf(sel) },
              ]}
            />
          }
          fields={
            <RoleInstitutions
              roles={ROLES}
              defaultRole={roleOf(sel)}
              boxes={boxesFor(
                (id) => worksIn(sel).some((i) => i.id === id),
                (id) => `institutions.${id}`,
                () => "on",
              )}
            />
          }
        />
      )}

      <Section title="Invite staff" surface="boxed">
        <ActionForm
          action={inviteStaffAction}
          submit="Send invite"
          primary
          className="grid max-w-xl gap-4 text-sm [&>button]:justify-self-start"
        >
          <Field label="Email" required>
            <Input name="email" type="email" required />
          </Field>
          <Field label="Full name" required>
            <Input name="fullName" required />
          </Field>
          <RoleInstitutions
            roles={ROLES}
            defaultRole=""
            boxes={boxesFor(
              () => false,
              () => "institutionIds",
              (id) => id,
            )}
          />
        </ActionForm>
      </Section>
    </>
  );
}
