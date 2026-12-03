import { asc } from "drizzle-orm";
import { Radio } from "@/components/ui/radio";
import { DateField } from "@/components/ui/date-field";
import { Input } from "@/components/ui/input";
import { Table } from "@/components/ui/table";
import { AddRow } from "@/components/AddRow";
import { Tag } from "@/components/ui/tag";
import { LockSection } from "@/components/LockSection";
import { saveYearsAction } from "@/lib/actions/masters";
import { unlockAction } from "@/lib/actions/unlock";
import { db } from "@/lib/db/client";
import { academicYear } from "@/lib/db/schema";
import { DateText } from "@/components/ui/date-text";
import { formatYear } from "@/lib/format";

const formTable =
  "w-full text-sm [&_td:first-child]:pl-0 [&_td:last-child]:pr-0 [&_th:first-child]:pl-0 [&_th:last-child]:pr-0 [&_th]:bg-transparent";

export default async function YearsPage() {
  const years = await db().select().from(academicYear).orderBy(asc(academicYear.startDate));
  return (
    <LockSection
      title="Academic years"
      onUnlock={unlockAction.bind(null, "masters", "years")}
      onSave={saveYearsAction}
      view={
        <Table
          label="Academic years"
          rows={years}
          rowId={(y) => y.id}
          empty={null}
          columns={[
            { key: "year", header: "Year", cell: (y) => <span className="font-medium">{formatYear(y.label)}</span> },
            { key: "starts", header: "Starts", type: "date", cell: (y) => <DateText value={y.startDate} /> },
            { key: "ends", header: "Ends", type: "date", cell: (y) => <DateText value={y.endDate} /> },
            { key: "current", header: "Current", cell: (y) => (y.isCurrent ? <Tag>Current</Tag> : null) },
          ]}
        />
      }
      fields={
        <table className={`${formTable} [&_tr:hover]:bg-transparent`}>
          <thead>
            <tr>
              <th>Year</th>
              <th>Starts</th>
              <th>Ends</th>
              <th>Current</th>
            </tr>
          </thead>
          <tbody>
            {years.map((y) => (
              <tr key={y.id}>
                <td>
                  <Input name={`label.${y.id}`} defaultValue={y.label} aria-label="Year" required />
                </td>
                <td>
                  <DateField name={`startDate.${y.id}`} defaultValue={y.startDate} aria-label="Starts" />
                </td>
                <td>
                  <DateField name={`endDate.${y.id}`} defaultValue={y.endDate} aria-label="Ends" />
                </td>
                <td>
                  <Radio className="mr-5" label="Current" name="current" value={y.id} defaultChecked={y.isCurrent} />
                </td>
              </tr>
            ))}
            <AddRow
              label="Add year"
              colSpan={4}
              cells={
                <>
                  <td>
                    <Input name="newYear.label" placeholder="2028-2029" aria-label="New year" />
                  </td>
                  <td>
                    <DateField name="newYear.startDate" aria-label="New year starts" />
                  </td>
                  <td>
                    <DateField name="newYear.endDate" aria-label="New year ends" />
                  </td>
                  <td />
                </>
              }
            />
          </tbody>
        </table>
      }
    />
  );
}
