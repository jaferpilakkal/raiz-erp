import { asc } from "drizzle-orm";
import { Checkbox } from "@/components/ui/checkbox";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import Link from "next/link";
import { ActionForm } from "@/components/ActionForm";
import { Card, cardTable } from "@/components/Card";
import { LinkPending } from "@/components/LinkPending";
import { Empty } from "@/components/ui/empty";
import { LockSection } from "@/components/LockSection";
import { recordGrid, Val } from "@/components/RecordSections";
import { inviteStaffAction } from "@/lib/actions/auth";
import { saveStaffAccessAction } from "@/lib/actions/masters";
import { unlockAction } from "@/lib/actions/unlock";
import { ROLE_LABEL } from "@/lib/authz";
import { db } from "@/lib/db/client";
import { institution, staffAccess, userProfile } from "@/lib/db/schema";
import { buttonVariants } from "@/components/ui/button";

const ROLES = Object.entries(ROLE_LABEL);

/** Screen 1, staff access: one role per person; officers and coordinators work in the institutions ticked here. */
export default async function StaffAccessPage({ searchParams }: { searchParams: Promise<{ user?: string }> }) {
  const { user } = await searchParams;
  const [staff, insts, access] = await Promise.all([
    db().select().from(userProfile).orderBy(asc(userProfile.fullName)),
    db().select().from(institution).orderBy(asc(institution.name)),
    db().select().from(staffAccess),
  ]);
  const worksIn = (u: (typeof staff)[number]) =>
    u.role === "super_admin"
      ? insts
      : insts.filter((i) => access.some((a) => a.userId === u.userId && a.institutionId === i.id));
  const sel = staff.find((s) => s.userId === user) ?? staff[0];
  const institutionBoxes = (box: (id: string) => { name: string; value: string; defaultChecked: boolean }) =>
    insts.map((i) => <Checkbox key={i.id} className="mr-5" label={i.name} {...box(i.id)} />);

  return (
    <>
      <div className="grid items-start gap-5 md:grid-cols-2">
        <Card title="Staff access">
          <table className={cardTable}>
            <thead>
              <tr>
                <th>Staff</th>
                <th>Role</th>
                <th>Institutions</th>
              </tr>
            </thead>
            <tbody>
              {staff.map((s) => (
                <tr key={s.userId} className={`border-t ${s.userId === sel?.userId ? "bg-accent" : ""}`}>
                  <td>
                    <Link prefetch={false} href={`?user=${s.userId}`} className={buttonVariants({ variant: "link" })}>
                      {s.fullName}
                      <LinkPending />
                    </Link>
                  </td>
                  <td>{ROLE_LABEL[s.role]}</td>
                  <td>
                    {s.role === "super_admin"
                      ? "All"
                      : worksIn(s)
                          .map((i) => i.name)
                          .join(", ") || <Empty />}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>

        {sel && (
          <LockSection
            key={sel.userId}
            title={sel.fullName}
            onUnlock={unlockAction.bind(null, "masters", "staff_access", sel.userId)}
            onSave={saveStaffAccessAction.bind(null, sel.userId)}
            view={
              <dl className={recordGrid}>
                <Val label="Role">{ROLE_LABEL[sel.role]}</Val>
                <Val label="Institutions">
                  {sel.role === "super_admin"
                    ? "All"
                    : worksIn(sel)
                        .map((i) => i.name)
                        .join(", ")}
                </Val>
              </dl>
            }
            fields={
              <div className="grid gap-4">
                <Field label="Role">
                  <Select name="role" defaultValue={sel.role}>
                    {ROLES.map(([value, label]) => (
                      <option key={value} value={value}>
                        {label}
                      </option>
                    ))}
                  </Select>
                </Field>
                <fieldset className="text-sm">
                  <legend className="mb-1 text-sm font-medium">Institutions (a super admin works in all)</legend>
                  {institutionBoxes((id) => ({
                    name: `institutions.${id}`,
                    value: "on",
                    defaultChecked: worksIn(sel).some((i) => i.id === id),
                  }))}
                </fieldset>
              </div>
            }
          />
        )}
      </div>

      <Card title="Invite staff">
        <ActionForm action={inviteStaffAction} submit="Send invite">
          <Input
            name="email"
            type="email"
            placeholder="Email"
            aria-label="Email"
            required
            className="min-w-0 flex-[1_1_14rem]"
          />
          <Input
            name="fullName"
            placeholder="Full name"
            aria-label="Full name"
            required
            className="min-w-0 flex-[1_1_14rem]"
          />
          <Select name="role" aria-label="Role" className="w-auto">
            {ROLES.map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </Select>
          {institutionBoxes((id) => ({ name: "institutionIds", value: id, defaultChecked: false }))}
        </ActionForm>
      </Card>
    </>
  );
}
