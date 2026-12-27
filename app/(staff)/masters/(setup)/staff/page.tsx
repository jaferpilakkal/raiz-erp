import { asc, inArray } from "drizzle-orm";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ActionForm } from "@/components/ActionForm";
import { LinkPending } from "@/components/LinkPending";
import { LockSection } from "@/components/LockSection";
import { RoleInstitutions } from "@/components/RoleInstitutions";
import { DescriptionList } from "@/components/ui/description-list";
import { OpenRecord, BesideRecord } from "@/components/ui/open-record";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Section } from "@/components/ui/section";
import { ROW_LINK, Table } from "@/components/ui/table";
import { inviteStaffAction } from "@/lib/actions/auth";
import { saveStaffAccessAction } from "@/lib/actions/masters";
import { unlockAction } from "@/lib/actions/unlock";
import { requireUser } from "@/lib/auth";
import { institutionsFor, may, ROLE_LABEL } from "@/lib/authz";
import { db } from "@/lib/db/client";
import { hrStarted } from "@/lib/db/hr/start";
import { institution, staffAccess, userProfile } from "@/lib/db/schema";
import { GRANT_ROLES } from "@/lib/validators/masters";

const ROLES: [string, string][] = GRANT_ROLES.map((r) => [r, ROLE_LABEL[r]]);

/**
 * Screen 10, Staff access: a tick per role at each institution, and for a Super Admin the Super Admin tick. An
 * institution admin sees the staff with a role in their institutions and only those lines; a person's roles elsewhere
 * are left as they are and not shown.
 */
export default async function StaffAccessPage({ searchParams }: { searchParams: Promise<{ user?: string }> }) {
  const { user: selected } = await searchParams;
  const me = await requireUser();
  if (!may(me, "staff.manage")) notFound();
  const mine = institutionsFor(me, "staff.manage"); // null: all
  const insts = await db()
    .select()
    .from(institution)
    .where(mine ? inArray(institution.id, [...mine]) : undefined)
    .orderBy(asc(institution.name));
  const shown = insts.map((i) => i.id);
  const [started, people, access] = await Promise.all([
    hrStarted(),
    db().select().from(userProfile).orderBy(asc(userProfile.fullName)),
    db().select().from(staffAccess).where(inArray(staffAccess.institutionId, shown)),
  ]);
  // an institution admin sees only people with a role in their institutions (and no Super Admin)
  const staff = mine
    ? people.filter((p) => p.role !== "super_admin" && access.some((a) => a.userId === p.userId))
    : people;
  const isSuper = (u: (typeof people)[number]) => u.role === "super_admin";
  const heldAt = (userId: string, institutionId: string) =>
    access.filter((a) => a.userId === userId && a.institutionId === institutionId).map((a) => a.role as string);
  const rolesText = (u: (typeof people)[number]) =>
    isSuper(u) ? (
      "Super Admin, all institutions"
    ) : !access.some((a) => a.userId === u.userId) ? (
      "No role"
    ) : (
      <ul>
        {insts
          .filter((i) => heldAt(u.userId, i.id).length)
          .map((i) => (
            <li key={i.id}>
              {i.name}:{" "}
              {heldAt(u.userId, i.id)
                .map((r) => ROLE_LABEL[r as keyof typeof ROLE_LABEL])
                .join(", ")}
            </li>
          ))}
      </ul>
    );
  const sel = staff.find((s) => s.userId === selected) ?? staff[0];
  const linesOf = (userId?: string) =>
    insts.map((i) => ({ id: i.id, name: i.name, held: userId ? heldAt(userId, i.id) : [] }));

  return (
    <>
      <BesideRecord>
        <Section title="Staff access">
          <Table
            label="Staff access"
            phone="list"
            rows={staff}
            rowId={(s) => s.userId}
            person={(s) => s.fullName}
            rowCurrent={(s) => s.userId === sel?.userId}
            empty={null}
            columns={[
              {
                key: "staff",
                header: "Staff",
                cell: (s) => (
                  <Link prefetch={false} href={`?user=${s.userId}`} className={ROW_LINK}>
                    {s.fullName}
                    <LinkPending />
                  </Link>
                ),
              },
              { key: "roles", header: "Roles", phone: "line", cell: rolesText },
            ]}
          />
        </Section>
      </BesideRecord>

      {sel && (
        <OpenRecord
          id="login"
          back={{ href: "/masters/staff", label: "Staff access" }}
          chosen={sel.userId === selected}
        >
          <LockSection
            key={sel.userId}
            title={sel.fullName}
            grid
            onUnlock={unlockAction.bind(null, "masters", "staff_access", sel.userId)}
            onSave={saveStaffAccessAction.bind(null, sel.userId)}
            view={<DescriptionList inline items={[{ label: "Roles", value: rolesText(sel) }]} />}
            fields={
              <RoleInstitutions
                roles={ROLES}
                lines={linesOf(sel.userId)}
                superAdmin={me.superAdmin ? isSuper(sel) : undefined}
              />
            }
          />
        </OpenRecord>
      )}

      {started ? (
        <p className="text-sm text-muted-foreground">
          A new login starts from a staff record: HR adds the person, and an admin gives the first role on their
          profile.
        </p>
      ) : (
        <Section title="Invite staff">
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
            <RoleInstitutions roles={ROLES} lines={linesOf()} superAdmin={me.superAdmin ? false : undefined} />
          </ActionForm>
        </Section>
      )}
    </>
  );
}
