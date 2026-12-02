import { asc } from "drizzle-orm";
import { notFound } from "next/navigation";
import { cardTable } from "@/components/Card";
import { inputClass } from "@/components/Field";
import { LockSection } from "@/components/LockSection";
import { Tag } from "@/components/ui/tag";
import { saveStaffMembersAction } from "@/lib/actions/masters";
import { unlockAction } from "@/lib/actions/unlock";
import { requireUser } from "@/lib/auth";
import { authorize } from "@/lib/authz";
import { db } from "@/lib/db/client";
import { institution, staffMember } from "@/lib/db/schema";

/** Class teachers are names without a login, one list per centre (requirements §5); screen 8 picks from them. */
export default async function StaffMembersPage() {
  // the page checks too: a layout alone is not re-run on every request
  if (!authorize(await requireUser(), "masters.manage").ok) notFound();
  const [insts, members] = await Promise.all([
    db().select().from(institution).orderBy(asc(institution.name)),
    db().select().from(staffMember).orderBy(asc(staffMember.fullName)),
  ]);
  return insts.map((i) => {
    const own = members.filter((m) => m.institutionId === i.id);
    return (
      <LockSection
        key={i.id}
        title={`${i.name} · staff members`}
        onUnlock={unlockAction.bind(null, "masters", "staff_members", i.id)}
        onSave={saveStaffMembersAction.bind(null, i.id)}
        view={
          <ul className="divide-y text-sm" data-testid={`staff-members-${i.shortCode}`}>
            {own.map((m) => (
              <li key={m.id} className={`py-2 ${m.isActive ? "font-medium" : "text-muted-foreground"}`}>
                {m.fullName} {!m.isActive && <Tag>Inactive</Tag>}
              </li>
            ))}
            {!own.length && <li className="py-2 text-muted-foreground">No staff members yet</li>}
          </ul>
        }
        fields={
          <table className={`${cardTable} [&_tr:hover]:bg-transparent`}>
            <thead>
              <tr>
                <th>Name</th>
                <th>Active</th>
              </tr>
            </thead>
            <tbody>
              {own.map((m) => (
                <tr key={m.id}>
                  <td>
                    <input
                      name={`name.${m.id}`}
                      defaultValue={m.fullName}
                      aria-label="Name"
                      required
                      className={inputClass}
                    />
                  </td>
                  <td>
                    <input
                      type="checkbox"
                      name={`active.${m.id}`}
                      defaultChecked={m.isActive}
                      aria-label={`${m.fullName} active`}
                    />
                  </td>
                </tr>
              ))}
              <tr>
                <td colSpan={2}>
                  <input
                    name="newMember.name"
                    placeholder="+ Staff member"
                    aria-label="New staff member"
                    className={inputClass}
                  />
                </td>
              </tr>
            </tbody>
          </table>
        }
      />
    );
  });
}
