import { asc } from "drizzle-orm";
import Link from "next/link";
import { ActionForm } from "@/components/ActionForm";
import { Field, inputClass } from "@/components/Field";
import { LinkPending } from "@/components/LinkPending";
import { LockSection } from "@/components/LockSection";
import { inviteStaffAction } from "@/lib/actions/auth";
import { saveStaffAccessAction } from "@/lib/actions/masters";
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
      <label key={i.id} className="mr-4">
        <input type="checkbox" {...box(i.id)} /> {i.name}
      </label>
    ));

  return (
    <>
      <div className="grid gap-4 md:grid-cols-2">
        <section className="rounded-xl border bg-card p-4">
          <h2 className="mb-3 font-medium">Staff access</h2>
          <table className="w-full text-left text-sm">
            <thead>
              <tr>
                <th>Staff</th>
                <th>Role</th>
                <th>Institutions</th>
              </tr>
            </thead>
            <tbody>
              {staff.map((s) => (
                <tr key={s.userId} className={s.userId === sel?.userId ? "bg-neutral-100" : undefined}>
                  <td>
                    <Link prefetch={false} href={`?user=${s.userId}`} className="font-medium">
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
                          .join(", ") || "—"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>

        {sel && (
          <LockSection
            key={sel.userId}
            title={sel.fullName}
            onSave={saveStaffAccessAction.bind(null, sel.userId)}
            view={
              <div className="grid gap-3">
                <Field label="Role">{ROLE_LABEL[sel.role]}</Field>
                <Field label="Institutions">
                  {sel.role === "super_admin"
                    ? "All"
                    : worksIn(sel)
                        .map((i) => i.name)
                        .join(", ") || "—"}
                </Field>
              </div>
            }
            fields={
              <div className="grid gap-3">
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
                  <legend className="text-neutral-500">Institutions (a super admin works in all)</legend>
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

      <section className="rounded-xl border bg-card p-4">
        <h2 className="mb-3 font-medium">Invite staff</h2>
        <ActionForm action={inviteStaffAction} submit="Send invite">
          <input name="email" type="email" placeholder="Email" aria-label="Email" required className={inputClass} />
          <input name="fullName" placeholder="Full name" aria-label="Full name" required className={inputClass} />
          <select name="role" aria-label="Role" className={inputClass}>
            {ROLES.map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
          {institutionBoxes((id) => ({ name: "institutionIds", value: id, defaultChecked: false }))}
        </ActionForm>
      </section>
    </>
  );
}
