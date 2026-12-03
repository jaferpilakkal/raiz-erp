import { asc } from "drizzle-orm";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Table } from "@/components/ui/table";
import { LockSection } from "@/components/LockSection";
import { NameList } from "@/components/ui/name-list";
import { AddRow } from "@/components/AddRow";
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
      <Checkbox
        key={i.id}
        className="mr-5 whitespace-nowrap"
        label={i.name}
        name={`${prefix}.${i.id}`}
        defaultChecked={!!programId && runs(programId, i.id)}
      />
    ));
  return (
    <LockSection
      title="Program catalogue"
      onUnlock={unlockAction.bind(null, "masters", "programs")}
      onSave={saveProgramsAction}
      view={
        <Table
          label="Program catalogue"
          rows={programs}
          rowId={(p) => p.id}
          empty={null}
          columns={[
            { key: "program", header: "Program", cell: (p) => <span className="font-medium">{p.name}</span> },
            {
              key: "grades",
              header: "Grades",
              cell: (p) => (
                <NameList
                  names={grades.filter((g) => g.programId === p.id).map((g) => formatGrade(g.name))}
                  noun="grade"
                />
              ),
            },
            {
              key: "runBy",
              header: "Run by",
              cell: (p) => (
                <NameList names={insts.filter((i) => runs(p.id, i.id)).map((i) => i.name)} noun="institution" />
              ),
            },
          ]}
        />
      }
      fields={
        <Table
          label="Program catalogue"
          hideCount
          rows={programs}
          rowId={(p) => p.id}
          empty={null}
          columns={[
            {
              key: "program",
              header: "Program",
              cell: (p) => <Input name={`name.${p.id}`} defaultValue={p.name} aria-label="Program" required />,
            },
            { key: "runBy", header: "Run by", cell: (p) => runBy(`runBy.${p.id}`, p.id) },
          ]}
          after={
            <AddRow
              label="Add program"
              colSpan={2}
              cells={
                <>
                  <td>
                    <Input name="newProgram.name" aria-label="New program" />
                  </td>
                  <td>{runBy("newProgram.runBy")}</td>
                </>
              }
            />
          }
        />
      }
    />
  );
}
