import { DialogForm } from "@/components/books/DialogForm";
import { Dialog } from "@/components/Dialog";
import { PickerForm } from "@/components/PickerForm";
import { EmptyState } from "@/components/ui/empty-state";
import { Field } from "@/components/ui/field";
import { ScrollBox } from "@/components/ui/scroll-box";
import { Select } from "@/components/ui/select";
import { Table } from "@/components/ui/table";
import { allocateAction } from "@/lib/actions/divisions";
import type { ClassMove } from "@/lib/db/divisions";
import { formatClass, formatSeats, isFull } from "@/lib/format";

/**
 * "Move a whole class" (Y7): a class of this year and one of next year's, picked into the address (`keep` is the page's
 * own part of it), then the count of its children and the button that allocates those approved already.
 */
export function MoveClass({ m, closeHref, keep }: { m: ClassMove; closeHref: string; keep: Record<string, string> }) {
  const movable = m.moving.length;
  return (
    <Dialog title="Move a whole class" closeHref={closeHref} closeButton={!movable}>
      <div className="grid gap-4">
        <PickerForm className="grid gap-4 sm:grid-cols-2">
          {Object.entries({ ...keep, move: "1" }).map(([name, value]) => (
            <input key={name} type="hidden" name={name} value={value} />
          ))}
          {/* no class chosen for you: one click must not allocate and print cards (Q20 A) */}
          <Field label="From, this year" required className="min-w-0">
            <Select name="from" required defaultValue={m.fromId ?? ""}>
              <option value="">Choose…</option>
              {m.classes.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.own ? c.label : `${c.label} · ${c.institution}`}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="To, next year" required className="min-w-0">
            <Select name="to" required defaultValue={m.to?.id ?? ""}>
              <option value="">Choose…</option>
              {m.targets.map((t) => (
                <option key={t.id} value={t.id}>
                  {formatClass(t.grade, t.name)}, {formatSeats(t.allocated, t.capacity)}
                  {isFull(t.allocated, t.capacity) ? ", full" : ""}
                </option>
              ))}
            </Select>
          </Field>
        </PickerForm>
        {m.fromId && !m.targets.length && (
          <p className="text-sm">Next year has no division for this class yet. Create it first.</p>
        )}
        {m.to && (
          <>
            <ScrollBox className="overflow-x-auto">
              <Table
                label="Children of the class"
                rows={m.lines}
                rowId={(l) => l.label}
                empty={<EmptyState centered>No children in this class.</EmptyState>}
                columns={[
                  {
                    key: "what",
                    header: `Of ${m.total} ${m.total === 1 ? "child" : "children"}`,
                    cell: (l) => l.label,
                  },
                  { key: "count", header: "", type: "numeric", cell: (l) => l.count },
                ]}
              />
            </ScrollBox>
            {!movable && <p className="text-sm">Nobody in this class can move yet.</p>}
            <p className="text-sm text-muted-foreground">A child approved later waits under Allocation, as today.</p>
          </>
        )}
        {m.to && movable > 0 && (
          <DialogForm
            action={allocateAction}
            submit={`Move ${movable} ${movable === 1 ? "child" : "children"}`}
            closeHref={closeHref}
          >
            <input type="hidden" name="divisionId" value={m.to.id} />
            {m.moving.map((id) => (
              <input key={id} type="hidden" name={`enrolment.${id}`} value="on" />
            ))}
          </DialogForm>
        )}
      </div>
    </Dialog>
  );
}
