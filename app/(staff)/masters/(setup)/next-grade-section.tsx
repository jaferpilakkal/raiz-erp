import { LockSection } from "@/components/LockSection";
import { Select } from "@/components/ui/select";
import { Table } from "@/components/ui/table";
import { saveNextGradesAction } from "@/lib/actions/masters";
import { unlockAction } from "@/lib/actions/unlock";
import { gradeChoices, nextGrades } from "@/lib/db/next-grade";
import { formatGrade } from "@/lib/format";

const LEAVES = "Leaves (Alumni)";

/** Each of an institution's grades with the grade its children move to (screen 10, A4). */
export async function NextGradeSection({ institution }: { institution: { id: string; name: string } }) {
  const [rows, choices] = await Promise.all([nextGrades(institution.id), gradeChoices()]);
  const title = `Next grade · ${institution.name}`;
  const institutions = [...new Set(choices.map((c) => c.institution))];
  return (
    <LockSection
      title={title}
      fold
      summary={`${rows.length} grades`}
      closed={!rows.length}
      onUnlock={unlockAction.bind(null, "masters", "next_grade", institution.id)}
      onSave={saveNextGradesAction.bind(null, institution.id)}
      view={
        <Table
          label={title}
          rows={rows}
          rowId={(g) => g.id}
          empty="No grade yet"
          columns={[
            { key: "grade", header: "Grade", cell: (g) => formatGrade(g.name) },
            {
              key: "next",
              header: "Next year",
              cell: ({ next }) => {
                if (next === undefined) return "Not set";
                if (next === null) return LEAVES;
                if (next.institutionId === institution.id) return formatGrade(next.name);
                return (
                  <>
                    {formatGrade(next.name)} · {next.institution}
                    <span className="block text-xs text-muted-foreground">
                      moves institution, keeps the admission number for life
                    </span>
                  </>
                );
              },
            },
          ]}
        />
      }
      fields={
        <Table
          label={title}
          rows={rows}
          rowId={(g) => g.id}
          empty={null}
          columns={[
            { key: "grade", header: "Grade", cell: (g) => formatGrade(g.name) },
            {
              key: "next",
              header: "Next year",
              cell: (g) => (
                <Select
                  name={`next.${g.id}`}
                  aria-label={`Next year for ${formatGrade(g.name)}`}
                  defaultValue={g.next === undefined ? "" : (g.next?.id ?? "leaves")}
                >
                  {g.next === undefined && <option value="">Not set</option>}
                  <option value="leaves">{LEAVES}</option>
                  {institutions.map((name) => (
                    <optgroup key={name} label={name}>
                      {choices
                        // the one kept stays in the list even when switched off, so a save does not change it
                        .filter((c) => c.institution === name && c.id !== g.id && (c.on || c.id === g.next?.id))
                        .map((c) => (
                          <option key={c.id} value={c.id}>
                            {formatGrade(c.name)}
                          </option>
                        ))}
                    </optgroup>
                  ))}
                </Select>
              ),
            },
          ]}
        />
      }
    />
  );
}
