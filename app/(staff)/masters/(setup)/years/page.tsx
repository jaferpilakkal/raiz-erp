import { asc } from "drizzle-orm";
import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { authorize } from "@/lib/authz";
import { Checkbox } from "@/components/ui/checkbox";
import { DateField } from "@/components/ui/date-field";
import { Input } from "@/components/ui/input";
import { Table } from "@/components/ui/table";
import { AddRow } from "@/components/AddRow";
import { Tag } from "@/components/ui/tag";
import { LockSection } from "@/components/LockSection";
import { saveYearsAction } from "@/lib/actions/masters";
import { unlockAction } from "@/lib/actions/unlock";
import { today } from "@/lib/db/applications";
import { db } from "@/lib/db/client";
import { institution } from "@/lib/db/schema";
import { yearsOf } from "@/lib/db/years";
import { DateText } from "@/components/ui/date-text";
import { formatYear } from "@/lib/format";
import { yearAfter, yearOn } from "@/lib/years";

/** Each institution's own years (screen 10, ADR-048). Current is the one that contains today: nothing to switch. */
export default async function YearsPage() {
  if (!authorize(await requireUser(), "masters.manage").ok) notFound();
  const [insts, years] = await Promise.all([
    db().select({ id: institution.id, name: institution.name }).from(institution).orderBy(asc(institution.name)),
    yearsOf(null),
  ]);
  const day = today();
  return insts.map((i) => {
    const own = years.filter((y) => y.institutionId === i.id);
    const now = yearOn(own, day);
    const started = !!now && now.startDate <= day;
    const current = started && day <= now.endDate ? now : null;
    const next = started ? yearAfter(own, now) : now; // before the first year and between two, the one to come
    const title = `Academic years · ${i.name}`;
    return (
      <LockSection
        key={i.id}
        title={title}
        onUnlock={unlockAction.bind(null, "masters", "years", i.id)}
        onSave={saveYearsAction.bind(null, i.id)}
        view={
          <Table
            label={title}
            rows={own}
            rowId={(y) => y.id}
            empty="No academic year yet"
            columns={[
              {
                key: "year",
                header: "Year",
                cell: (y) => <span className="font-semibold">{formatYear(y.label)}</span>,
              },
              { key: "first", header: "First day", type: "date", cell: (y) => <DateText value={y.startDate} /> },
              { key: "last", header: "Last day", type: "date", cell: (y) => <DateText value={y.endDate} /> },
              { key: "form", header: "Parent form", cell: (y) => (y.openOnForm ? "Open" : "Closed") },
              {
                key: "now",
                header: "Now",
                cell: (y) => (y === current ? <Tag>Current</Tag> : y === next ? <Tag>Next</Tag> : null),
              },
            ]}
          />
        }
        fields={
          <Table
            label={title}
            rows={own}
            rowId={(y) => y.id}
            empty={null}
            columns={[
              {
                key: "year",
                header: "Year",
                cell: (y) => <Input name={`label.${y.id}`} defaultValue={y.label} aria-label="Year" required />,
              },
              {
                key: "first",
                header: "First day",
                cell: (y) => (
                  <DateField name={`startDate.${y.id}`} defaultValue={y.startDate} aria-label="First day" required />
                ),
              },
              {
                key: "last",
                header: "Last day",
                cell: (y) => (
                  <DateField name={`endDate.${y.id}`} defaultValue={y.endDate} aria-label="Last day" required />
                ),
              },
              {
                key: "form",
                header: "Parent form",
                cell: (y) => <Checkbox name={`open.${y.id}`} defaultChecked={y.openOnForm} label="Open" />,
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
                      <DateField name="newYear.startDate" aria-label="New year's first day" />
                    </td>
                    <td>
                      <DateField name="newYear.endDate" aria-label="New year's last day" />
                    </td>
                    <td>
                      <Checkbox name="newYear.open" label="Open" />
                    </td>
                  </>
                }
              />
            }
          />
        }
      />
    );
  });
}
