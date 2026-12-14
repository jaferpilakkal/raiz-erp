import { AddRow } from "@/components/AddRow";
import { Checkbox } from "@/components/ui/checkbox";
import { DateField } from "@/components/ui/date-field";
import { Input } from "@/components/ui/input";
import { Table } from "@/components/ui/table";

/** A school year's holidays behind the switch (H13). The form around it carries `Seen`. */
export function HolidayFields({ rows }: { rows: { id: string; from: string; to: string; name: string }[] }) {
  return (
    <Table
      label="Holidays"
      rows={rows}
      rowId={(h) => h.id}
      empty={null}
      columns={[
        {
          key: "from",
          header: "From",
          cell: (h) => (
            <DateField name={`from.${h.id}`} defaultValue={h.from} aria-label={`${h.name}: from`} required />
          ),
        },
        {
          key: "to",
          header: "To",
          cell: (h) => <DateField name={`to.${h.id}`} defaultValue={h.to} aria-label={`${h.name}: to`} required />,
        },
        {
          key: "name",
          header: "Name",
          cell: (h) => (
            <Input name={`name.${h.id}`} defaultValue={h.name} aria-label="Holiday's name" maxLength={80} required />
          ),
        },
        {
          key: "remove",
          header: "Remove",
          cell: (h) => <Checkbox name={`remove.${h.id}`} aria-label={`Remove ${h.name}`} />,
        },
      ]}
      after={
        <AddRow
          label="Add holiday"
          colSpan={4}
          cells={
            <>
              <td>
                <DateField name="newFrom" aria-label="New holiday: from" />
              </td>
              <td>
                <DateField name="newTo" aria-label="New holiday: to" />
              </td>
              <td colSpan={2}>
                <Input name="newName" aria-label="New holiday: name" maxLength={80} />
              </td>
            </>
          }
        />
      }
    />
  );
}
