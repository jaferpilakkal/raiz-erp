import { asc } from "drizzle-orm";
import { Input } from "@/components/ui/input";
import { LockSection } from "@/components/LockSection";
import { saveGradesAction } from "@/lib/actions/masters";
import { unlockAction } from "@/lib/actions/unlock";
import { formatGrade } from "@/lib/format";
import { db } from "@/lib/db/client";
import { grade, program } from "@/lib/db/schema";
import { AddRow } from "@/components/AddRow";
import { Tag } from "@/components/ui/tag";
import { EmptyState } from "@/components/ui/empty-state";

const formTable =
  "w-full text-sm [&_td:first-child]:pl-0 [&_td:last-child]:pr-0 [&_th:first-child]:pl-0 [&_th:last-child]:pr-0 [&_th]:bg-transparent";

/** A grade name means the same thing everywhere within its program (requirements §4.1). */
export default async function GradesPage() {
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
          <table className={`${formTable} [&_tr:hover]:bg-transparent`}>
            <thead>
              <tr>
                <th>Grade</th>
                <th>Order</th>
              </tr>
            </thead>
            <tbody>
              {own.map((g) => (
                <tr key={g.id}>
                  <td>
                    <Input name={`name.${g.id}`} defaultValue={g.name} aria-label="Grade" required />
                  </td>
                  <td>
                    <Input
                      name={`sequence.${g.id}`}
                      defaultValue={g.sequence}
                      aria-label="Order"
                      type="number"
                      min={1}
                      className="w-20"
                    />
                  </td>
                </tr>
              ))}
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
            </tbody>
          </table>
        }
      />
    );
  });
}
