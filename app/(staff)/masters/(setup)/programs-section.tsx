import { asc, eq } from "drizzle-orm";
import { Fragment } from "react";
import { AddRow } from "@/components/AddRow";
import { LockSection } from "@/components/LockSection";
import { InUse, Named } from "@/components/NameFields";
import { Input } from "@/components/ui/input";
import { Table } from "@/components/ui/table";
import { saveProgramsAction } from "@/lib/actions/masters";
import { unlockAction } from "@/lib/actions/unlock";
import { db } from "@/lib/db/client";
import { grade, program } from "@/lib/db/schema";
import { formatGrade } from "@/lib/format";

/** An institution's own programs, each with its grades in order (screen 10, ADR-048). */
export async function ProgramsSection({ institution }: { institution: { id: string; name: string } }) {
  const [programs, grades] = await Promise.all([
    db().select().from(program).where(eq(program.institutionId, institution.id)).orderBy(asc(program.name)),
    db().select().from(grade).where(eq(grade.institutionId, institution.id)).orderBy(asc(grade.sequence)),
  ]);
  const title = `Programs & grades · ${institution.name}`;
  return (
    <LockSection
      title={title}
      fold
      summary={programs.map((p) => p.name).join(", ")}
      onUnlock={unlockAction.bind(null, "masters", "programs", institution.id)}
      onSave={saveProgramsAction.bind(null, institution.id)}
      view={
        <Table
          label={title}
          rows={programs}
          rowId={(p) => p.id}
          empty="No program yet"
          columns={[
            {
              key: "program",
              header: "Program",
              cell: (p) => (
                <span className="font-semibold">
                  <Named name={p.name} on={p.isActive} />
                </span>
              ),
            },
            {
              key: "grades",
              header: "Grades, in order",
              cell: (p) =>
                grades
                  .filter((g) => g.programId === p.id)
                  .map((g, i) => (
                    <Fragment key={g.id}>
                      {i > 0 && ", "}
                      <Named name={formatGrade(g.name)} on={g.isActive} />
                    </Fragment>
                  )),
            },
          ]}
        />
      }
      fields={
        <div className="flex flex-col gap-5">
          <Table
            label="Programs"
            rows={programs}
            rowId={(p) => p.id}
            empty={null}
            columns={[
              {
                key: "program",
                header: "Program",
                cell: (p) => <Input name={`name.${p.id}`} defaultValue={p.name} aria-label="Program" required />,
              },
              {
                key: "active",
                header: "In use",
                cell: (p) => (
                  <InUse name={`programOn.${p.id}`} defaultChecked={p.isActive} aria-label={`${p.name} in use`} />
                ),
              },
            ]}
            after={
              <AddRow
                label="Add program"
                colSpan={2}
                cells={
                  <td colSpan={2}>
                    <Input name="newProgram.name" aria-label="New program" />
                  </td>
                }
              />
            }
          />
          {programs.map((p) => (
            <Table
              key={p.id}
              label={`${p.name} grades`}
              rows={grades.filter((g) => g.programId === p.id)}
              rowId={(g) => g.id}
              empty={null}
              columns={[
                {
                  key: "name",
                  header: `${p.name} grades`,
                  cell: (g) => <Input name={`grade.${g.id}`} defaultValue={g.name} aria-label="Grade" required />,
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
                {
                  key: "active",
                  header: "In use",
                  cell: (g) => (
                    <InUse
                      name={`gradeOn.${g.id}`}
                      defaultChecked={g.isActive}
                      aria-label={`${formatGrade(g.name)} in use`}
                    />
                  ),
                },
              ]}
              after={
                <AddRow
                  label="Add grade"
                  colSpan={3}
                  cells={
                    <>
                      <td>
                        <Input name={`newGrade.${p.id}.name`} aria-label="New grade" />
                      </td>
                      <td>
                        <Input
                          name={`newGrade.${p.id}.sequence`}
                          aria-label="New grade order"
                          type="number"
                          min={1}
                          className="w-20"
                        />
                      </td>
                      <td />
                    </>
                  }
                />
              }
            />
          ))}
        </div>
      }
    />
  );
}
