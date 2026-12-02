import { asc } from "drizzle-orm";
import { cardTable } from "@/components/Card";
import { choiceClass, inputClass } from "@/components/Field";
import { LockSection } from "@/components/LockSection";
import { Empty } from "@/components/ui/empty";
import { saveProgramsAction } from "@/lib/actions/masters";
import { unlockAction } from "@/lib/actions/unlock";
import { db } from "@/lib/db/client";
import { formatGrade } from "@/lib/format";
import { grade, institution, institutionProgram, program } from "@/lib/db/schema";

/** Program catalogue: programs are global and linked to the institutions that run them (requirements §4.1). */
export async function ProgramCatalogue() {
  const [programs, insts, links, grades] = await Promise.all([
    db().select().from(program).orderBy(asc(program.name)),
    db().select().from(institution).orderBy(asc(institution.name)),
    db().select().from(institutionProgram),
    db().select().from(grade).orderBy(asc(grade.sequence)),
  ]);
  const runs = (p: string, i: string) => links.some((l) => l.programId === p && l.institutionId === i);
  const runBy = (prefix: string, programId?: string) =>
    insts.map((i) => (
      <label key={i.id} className={`${choiceClass} whitespace-nowrap`}>
        <input type="checkbox" name={`${prefix}.${i.id}`} defaultChecked={!!programId && runs(programId, i.id)} />{" "}
        {i.name}
      </label>
    ));
  return (
    <LockSection
      title="Program catalogue"
      onUnlock={unlockAction.bind(null, "masters", "programs")}
      onSave={saveProgramsAction}
      view={
        <table className={cardTable}>
          <thead>
            <tr>
              <th>Program</th>
              <th>Grades</th>
              <th>Run by</th>
            </tr>
          </thead>
          <tbody>
            {programs.map((p) => (
              <tr key={p.id} className="border-t">
                <td className="font-medium">{p.name}</td>
                <td>
                  {grades
                    .filter((g) => g.programId === p.id)
                    .map((g) => formatGrade(g.name))
                    .join(", ") || <Empty />}
                </td>
                <td>
                  {insts
                    .filter((i) => runs(p.id, i.id))
                    .map((i) => i.name)
                    .join(", ") || <Empty />}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      }
      fields={
        <table className={`${cardTable} [&_tr:hover]:bg-transparent`}>
          <tbody>
            {programs.map((p) => (
              <tr key={p.id}>
                <td>
                  <input
                    name={`name.${p.id}`}
                    defaultValue={p.name}
                    aria-label="Program"
                    className={inputClass}
                    required
                  />
                </td>
                <td>{runBy(`runBy.${p.id}`, p.id)}</td>
              </tr>
            ))}
            <tr>
              <td>
                <input name="newProgram.name" placeholder="+ Program" aria-label="New program" className={inputClass} />
              </td>
              <td>{runBy("newProgram.runBy")}</td>
            </tr>
          </tbody>
        </table>
      }
    />
  );
}
