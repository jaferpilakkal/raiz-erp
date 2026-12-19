import { and, asc, inArray, isNull } from "drizzle-orm";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { notFound } from "next/navigation";
import { LockSection } from "@/components/LockSection";
import { AddRow } from "@/components/AddRow";
import { Table } from "@/components/ui/table";
import { Tag } from "@/components/ui/tag";
import { EmptyState } from "@/components/ui/empty-state";
import { saveStaffMembersAction } from "@/lib/actions/masters";
import { unlockAction } from "@/lib/actions/unlock";
import { requireUser } from "@/lib/auth";
import { institutionsFor, may } from "@/lib/authz";
import { db } from "@/lib/db/client";
import { hrStarted } from "@/lib/db/hr/start";
import { itsPerson } from "@/lib/db/hr/staff";
import { institution, staffEmployment, staffMember } from "@/lib/db/schema";

/**
 * Class teachers are names without a login, one list per centre (requirements §5); screen 8 picks from them. Gone once
 * HR has joined them to their staff records (plan M18, decision 10).
 */
export default async function StaffMembersPage() {
  // the page checks too: a layout alone is not re-run on every request
  const user = await requireUser();
  if (!may(user, "institution.settings") || (await hrStarted())) notFound();
  const mine = institutionsFor(user, "institution.settings"); // null: all
  const [insts, members] = await Promise.all([
    db()
      .select()
      .from(institution)
      .where(mine ? inArray(institution.id, [...mine]) : undefined)
      .orderBy(asc(institution.name)),
    db()
      .select({
        id: staffMember.id,
        fullName: staffMember.fullName,
        isActive: staffEmployment.isActive,
        institutionId: staffEmployment.institutionId,
      })
      .from(staffEmployment)
      .innerJoin(staffMember, itsPerson)
      .where(and(isNull(staffEmployment.joinedOn), isNull(staffMember.userId)))
      .orderBy(asc(staffMember.fullName)),
  ]);
  return insts.map((i) => {
    const own = members.filter((m) => m.institutionId === i.id);
    return (
      <LockSection
        key={i.id}
        title={`${i.name} staff members`}
        onUnlock={unlockAction.bind(null, "masters", "staff_members", i.id)}
        onSave={saveStaffMembersAction.bind(null, i.id)}
        view={
          <ul className="divide-y text-sm" data-testid={`staff-members-${i.shortCode}`}>
            {own.map((m) => (
              <li key={m.id} className={`py-2 ${m.isActive ? "font-semibold" : "text-muted-foreground"}`}>
                {m.fullName} {!m.isActive && <Tag>Inactive</Tag>}
              </li>
            ))}
            {!own.length && (
              <li className="py-2">
                <EmptyState>No staff members yet</EmptyState>
              </li>
            )}
          </ul>
        }
        fields={
          <Table
            label={`${i.name} staff members`}
            rows={own}
            rowId={(m) => m.id}
            empty={null}
            columns={[
              {
                key: "name",
                header: "Name",
                cell: (m) => <Input name={`name.${m.id}`} defaultValue={m.fullName} aria-label="Name" required />,
              },
              {
                key: "active",
                header: "Active",
                cell: (m) => (
                  <Checkbox name={`active.${m.id}`} defaultChecked={m.isActive} aria-label={`${m.fullName} active`} />
                ),
              },
            ]}
            after={
              <AddRow
                label="Add staff member"
                colSpan={2}
                cells={
                  <td colSpan={2}>
                    <Input name="newMember.name" aria-label="New staff member" />
                  </td>
                }
              />
            }
          />
        }
      />
    );
  });
}
