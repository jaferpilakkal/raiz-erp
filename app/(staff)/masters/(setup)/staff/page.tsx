import { asc } from "drizzle-orm";
import Link from "next/link";
import { ActionForm } from "@/components/ActionForm";
import { Card, cardTable } from "@/components/Card";
import { choiceClass, Field, inputClass, legendClass } from "@/components/Field";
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
    insts.map((i) => (
      <label key={i.id} className={choiceClass}>
        <input type="checkbox" {...box(i.id)} /> {i.name}
      </label>
    ));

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
                <tr key={s.userId} className={`border-t ${s.userId === sel?.userId ? "bg-status-office-soft/60" : ""}`}>
                  <td>
                    <Link
                      prefetch={false}
                      href={`?user=${s.userId}`}
                      className="font-medium text-primary underline-offset-4 hover:underline"
                    >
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
                  <select name="role" defaultValue={sel.role} className={inputClass}>
                    {ROLES.map(([value, label]) => (
                      <option key={value} value={value}>
                        {label}
                      </option>
                    ))}
                  </select>
                </Field>
                <fieldset className="text-sm">
                  <legend className={legendClass}>Institutions (a super admin works in all)</legend>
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
          <input
            name="email"
            type="email"
            placeholder="Email"
            aria-label="Email"
            required
            className={`${inputClass} min-w-0 flex-[1_1_14rem]`}
          />
          <input
            name="fullName"
            placeholder="Full name"
            aria-label="Full name"
            required
            className={`${inputClass} min-w-0 flex-[1_1_14rem]`}
          />
          <select name="role" aria-label="Role" className={`${inputClass} w-auto!`}>
            {ROLES.map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
          {institutionBoxes((id) => ({ name: "institutionIds", value: id, defaultChecked: false }))}
        </ActionForm>
      </Card>
    </>
  );
}
