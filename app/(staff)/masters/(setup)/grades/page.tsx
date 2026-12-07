import { asc } from "drizzle-orm";
import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { authorize } from "@/lib/authz";
import { Input } from "@/components/ui/input";
import { LockSection } from "@/components/LockSection";
import { saveGradesAction } from "@/lib/actions/masters";
import { unlockAction } from "@/lib/actions/unlock";
import { formatGrade } from "@/lib/format";
import { db } from "@/lib/db/client";
import { grade, program } from "@/lib/db/schema";
import { AddRow } from "@/components/AddRow";
import { Table } from "@/components/ui/table";
import { Tag } from "@/components/ui/tag";
import { EmptyState } from "@/components/ui/empty-state";

/** A grade name means the same thing everywhere within its program (requirements §4.1). */
export default async function GradesPage() {
  if (!authorize(await requireUser(), "masters.manage").ok) notFound();
  const [programs, grades] = await Promise.all([
    db().select().from(program).orderBy(asc(program.name)),
    db().select().from(grade).orderBy(asc(grade.sequence)),
  ]);
  return programs.map((p) => {
    const own = grades.filter((g) => g.programId === p.id);
    return (
      <LockSection
        key={p.id}
        title={`${p.name} grades`}
        onUnlock={unlockAction.bind(null, "masters", "grades", p.id)}
        onSave={saveGradesAction.bind(null, p.id)}
        view={
          own.length ? (
            <p className="flex flex-wrap gap-2">
              {own.map((g) => (
                <Tag key={g.id}>{formatGrade(g.name)}</Tag>
              ))}
            </p>
          ) : (
            <EmptyState>No grades yet</EmptyState>
          )
        }
        fields={
          <Table
            label={`${p.name} grades`}
            rows={own}
            rowId={(g) => g.id}
            empty={null}
            columns={[
              {
                key: "name",
                header: "Grade",
                cell: (g) => <Input name={`name.${g.id}`} defaultValue={g.name} aria-label="Grade" required />,
              },
              {
                key: "order",
                header: "Order",
                cell: (g) => (
                  <Input
                    name={`sequence.${g.id}`}
                    defaultValue={g.sequence}
                    aria-label="Order"
                    type="number"
                    min={1}
                    className="w-20"
                  />
                ),
              },
            ]}
            after={
              <AddRow
                label="Add grade"
                colSpan={2}
                cells={
                  <>
                    <td>
                      <Input name="newGrade.name" aria-label="New grade" />
                    </td>
                    <td>
                      <Input
                        name="newGrade.sequence"
                        aria-label="New grade order"
                        type="number"
                        min={1}
                        className="w-20"
                      />
                    </td>
                  </>
                }
              />
            }
          />
        }
      />
    );
  });
}
