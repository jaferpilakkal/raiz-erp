import { Badge } from "@/components/ui/badge";
import type { Column } from "@/components/ui/table";
import type { AppraisalRow } from "@/lib/db/hr/appraisals";
import { formatDate } from "@/lib/format";
import { APPRAISAL_STATE, average, periodText } from "@/lib/hr/appraisal";

/** An appraisal's columns as H10, a profile and My page list them. */
export const APPRAISAL_COLUMNS = {
  period: { key: "period", header: "Period", phone: "line", type: "date", cell: (a) => periodText(a.from, a.to) },
  state: {
    key: "state",
    header: "State",
    type: "status",
    cell: (a) => (
      <Badge role={APPRAISAL_STATE[a.state].role}>
        {a.finishedOn ? `Finished ${formatDate(a.finishedOn)}` : APPRAISAL_STATE[a.state].label}
      </Badge>
    ),
  },
  average: {
    key: "average",
    header: "Average",
    type: "numeric",
    cell: (a) => a.state !== "to_fill" && a.marks && average(a.marks),
  },
} satisfies Record<string, Column<AppraisalRow>>;
