import { AddRow } from "@/components/AddRow";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Table } from "@/components/ui/table";
import { Tag } from "@/components/ui/tag";

/** An "In use" box that posts "on" or, unticked, "": the server tells an untick from a row the form did not show. */
export function InUse({ name, ...props }: React.ComponentProps<typeof Checkbox>) {
  return (
    <>
      <input type="hidden" name={name} value="" />
      <Checkbox name={name} {...props} />
    </>
  );
}

/** A name on a record, muted and tagged while it is switched off. */
export const Named = ({ name, on }: { name: string; on: boolean }) => (
  <span className={on ? undefined : "text-muted-foreground"}>
    {name} {!on && <Tag>Not in use</Tag>}
  </span>
);

/** A list of names behind the switch: directors, categories, HR's short lists. The form around it carries `Seen`. The ones in `fixed` are Raiz's own and stay on. */
export function NameFields({
  label,
  add,
  rows,
  newName = "newName",
}: {
  label: string;
  add: string;
  /** The field of the added name, where one form holds several lists. */
  newName?: string;
  rows: { id: string; name: string; isActive: boolean; fixed?: boolean }[];
}) {
  return (
    <Table
      label={label}
      rows={rows}
      rowId={(r) => r.id}
      empty={null}
      columns={[
        {
          key: "name",
          header: "Name",
          cell: (r) => <Input name={`name.${r.id}`} defaultValue={r.name} aria-label="Name" maxLength={80} required />,
        },
        {
          key: "active",
          header: "In use",
          cell: (r) =>
            r.fixed ? (
              <Tag>Needed by the books</Tag>
            ) : (
              <Checkbox name={`active.${r.id}`} defaultChecked={r.isActive} aria-label={`${r.name} in use`} />
            ),
        },
      ]}
      after={
        <AddRow
          label={add}
          colSpan={2}
          cells={
            <td colSpan={2}>
              <Input name={newName} aria-label={newName === "newName" ? "New name" : `${add}: name`} maxLength={80} />
            </td>
          }
        />
      }
    />
  );
}
