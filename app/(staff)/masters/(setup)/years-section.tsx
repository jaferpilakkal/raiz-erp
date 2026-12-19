import { Table } from "@/components/ui/table";
import { Tag } from "@/components/ui/tag";
import { LockSection } from "@/components/LockSection";
import { YearsFields } from "@/components/YearsFields";
import { saveYearsAction } from "@/lib/actions/masters";
import { unlockAction } from "@/lib/actions/unlock";
import { today } from "@/lib/db/applications";
import { yearsOf } from "@/lib/db/years";
import { DateText } from "@/components/ui/date-text";
import { billedLabel, termStart } from "@/lib/fees/terms";
import { formatDate, formatYear } from "@/lib/format";
import { yearAfter, yearOn } from "@/lib/years";

/**
 * An institution's own years (screen 10, ADR-048). Current is the one that contains today, and the last one once they
 * are all over: nothing to switch.
 */
export async function YearsSection({ institution }: { institution: { id: string; name: string } }) {
  const own = await yearsOf([institution.id]);
  const day = today();
  const now = yearOn(own, day);
  const current = now && now.startDate <= day ? now : null;
  const next = current ? yearAfter(own, current) : now; // before the first year and between two, the one to come
  const title = `Academic years · ${institution.name}`;
  return (
    <LockSection
      title={title}
      onUnlock={unlockAction.bind(null, "masters", "years", institution.id)}
      onSave={saveYearsAction.bind(null, institution.id)}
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
            {
              key: "terms",
              header: "Terms start",
              // "1 Apr · 1 Sep · 1 Jan": a term's first day, without its year
              cell: (y) => ([1, 2, 3] as const).map((t) => formatDate(termStart(t, y)).slice(0, -5)).join(" · "),
            },
            { key: "months", header: "Billed months", cell: billedLabel },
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
        <YearsFields
          label={title}
          years={own.map(({ id, label, startDate, endDate, termMonths, openOnForm }) => ({
            id,
            label,
            startDate,
            endDate,
            termMonths,
            openOnForm,
          }))}
        />
      }
    />
  );
}
