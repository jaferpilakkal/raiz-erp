import { asc } from "drizzle-orm";
import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { authorize } from "@/lib/authz";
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

export default async function YearsPage() {
  if (!authorize(await requireUser(), "masters.manage").ok) notFound();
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
            { key: "year", header: "Year", cell: (y) => <span className="font-semibold">{formatYear(y.label)}</span> },
            { key: "starts", header: "Starts", type: "date", cell: (y) => <DateText value={y.startDate} /> },
            { key: "ends", header: "Ends", type: "date", cell: (y) => <DateText value={y.endDate} /> },
            { key: "current", header: "Current", cell: (y) => (y.isCurrent ? <Tag>Current</Tag> : null) },
          ]}
        />
      }
      fields={
        <Table
          label="Academic years"
          rows={years}
          rowId={(y) => y.id}
          empty={null}
          columns={[
            {
              key: "year",
              header: "Year",
              cell: (y) => <Input name={`label.${y.id}`} defaultValue={y.label} aria-label="Year" required />,
            },
            {
              key: "starts",
              header: "Starts",
              cell: (y) => <DateField name={`startDate.${y.id}`} defaultValue={y.startDate} aria-label="Starts" />,
            },
            {
              key: "ends",
              header: "Ends",
              cell: (y) => <DateField name={`endDate.${y.id}`} defaultValue={y.endDate} aria-label="Ends" />,
            },
            {
              key: "current",
              header: "Current",
              cell: (y) => (
                <Radio className="mr-5" label="Current" name="current" value={y.id} defaultChecked={y.isCurrent} />
              ),
            },
          ]}
          after={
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
          }
        />
      }
    />
  );
}
