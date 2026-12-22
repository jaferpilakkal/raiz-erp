"use client";

import { useState } from "react";
import { Checkbox } from "@/components/ui/checkbox";
import { Radio } from "@/components/ui/radio";
import { formatClass, formatGrade } from "@/lib/format";

export type ForChoices = {
  grades: { id: string; name: string }[];
  divisions: { id: string; grade: string; name: string }[];
};

/** "For" of a parents' circular (T5): the whole institution, or chosen grades, or chosen classes. */
export function CircularFor({
  grades,
  divisions,
  chosen = [],
}: ForChoices & { chosen?: { gradeId: string; divisionId: string | null }[] }) {
  const [scope, setScope] = useState(
    !chosen.length ? "all" : chosen.every((c) => !c.divisionId) ? "grades" : "classes",
  );
  const ids = new Set(chosen.map((c) => c.divisionId ?? c.gradeId));
  const boxes =
    scope === "grades"
      ? grades.map((g) => ({ id: g.id, label: formatGrade(g.name) }))
      : divisions.map((d) => ({ id: d.id, label: formatClass(d.grade, d.name) }));
  return (
    <fieldset className="grid gap-2 text-sm" data-for>
      <legend className="mb-1 font-semibold">For</legend>
      <div className="flex flex-wrap gap-x-4">
        {[
          ["all", "The whole institution"],
          ["grades", "Grades"],
          ["classes", "Classes"],
        ].map(([value, label]) => (
          <Radio
            key={value}
            label={label}
            name="scope"
            value={value}
            checked={scope === value}
            onChange={() => setScope(value!)}
          />
        ))}
      </div>
      {scope !== "all" && (
        <div className="flex flex-wrap gap-x-4 gap-y-1" key={scope}>
          {boxes.map((b) => (
            <Checkbox
              key={b.id}
              label={b.label}
              name={scope === "grades" ? "gradeIds" : "divisionIds"}
              value={b.id}
              defaultChecked={ids.has(b.id)}
            />
          ))}
          {!boxes.length && <span className="text-muted-foreground">No class yet this year.</span>}
        </div>
      )}
      <p className="text-xs text-muted-foreground">The whole institution, or chosen grades, or chosen classes.</p>
    </fieldset>
  );
}
