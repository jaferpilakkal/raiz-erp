import { asc } from "drizzle-orm";
import { cardTable } from "@/components/Card";
import { inputClass } from "@/components/Field";
import { LockSection } from "@/components/LockSection";
import { saveGradesAction } from "@/lib/actions/masters";
import { unlockAction } from "@/lib/actions/unlock";
import { formatGrade } from "@/lib/format";
import { db } from "@/lib/db/client";
import { grade, program } from "@/lib/db/schema";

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
        title={`${p.name} · grades`}
        onUnlock={unlockAction.bind(null, "masters", "grades", p.id)}
        onSave={saveGradesAction.bind(null, p.id)}
        view={
          own.length ? (
            <p className="flex flex-wrap gap-2">
              {own.map((g) => (
                <span key={g.id} className="rounded-full bg-muted px-3 py-1 text-sm font-medium">
                  {formatGrade(g.name)}
                </span>
              ))}
            </p>
          ) : (
            <p className="text-sm text-muted-foreground">No grades yet</p>
          )
        }
        fields={
          <table className={`${cardTable} [&_tr:hover]:bg-transparent`}>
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
                    <input
                      name={`name.${g.id}`}
                      defaultValue={g.name}
                      aria-label="Grade"
                      required
                      className={inputClass}
                    />
                  </td>
                  <td>
                    <input
                      name={`sequence.${g.id}`}
                      defaultValue={g.sequence}
                      aria-label="Order"
                      type="number"
                      min={1}
                      className={`${inputClass} w-20!`}
                    />
                  </td>
                </tr>
              ))}
              <tr>
                <td>
                  <input name="newGrade.name" placeholder="+ Grade" aria-label="New grade" className={inputClass} />
                </td>
                <td>
                  <input
                    name="newGrade.sequence"
                    aria-label="New grade order"
                    type="number"
                    min={1}
                    className={`${inputClass} w-20!`}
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
