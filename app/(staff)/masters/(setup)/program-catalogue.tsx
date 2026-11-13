import { asc } from "drizzle-orm";
import { inputClass } from "@/components/Field";
import { LockSection } from "@/components/LockSection";
import { saveProgramsAction } from "@/lib/actions/masters";
import { db } from "@/lib/db/client";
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
      <label key={i.id} className="mr-3 whitespace-nowrap">
        <input type="checkbox" name={`${prefix}.${i.id}`} defaultChecked={!!programId && runs(programId, i.id)} />{" "}
        {i.name}
      </label>
    ));
  return (
    <LockSection
      title="Program catalogue"
      onSave={saveProgramsAction}
      view={
        <table className="w-full text-left text-sm">
          <thead>
            <tr>
              <th>Program</th>
              <th>Grades</th>
              <th>Run by</th>
            </tr>
          </thead>
          <tbody>
            {programs.map((p) => (
              <tr key={p.id}>
                <td className="font-medium">{p.name}</td>
                <td>
                  {grades
                    .filter((g) => g.programId === p.id)
                    .map((g) => g.name)
                    .join(", ") || "—"}
                </td>
                <td>
                  {insts
                    .filter((i) => runs(p.id, i.id))
                    .map((i) => i.name)
                    .join(", ") || "—"}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      }
      fields={
        <table className="w-full text-left text-sm">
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
