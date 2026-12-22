import { Badge } from "@/components/ui/badge";
import { STATUS_ROLE } from "@/components/ui/status-roles";
import type { TeacherStatus } from "@/lib/teachers/classes";

/** A teacher's status today (T2, T3): away for a day or two, they stay Active with a line under it, as drawn. */
export function TeacherStatusCell({ status }: { status: TeacherStatus }) {
  if (status === "On long leave") return <Badge role="warning">{status}</Badge>;
  return (
    <>
      <Badge role={STATUS_ROLE.active}>Active</Badge>
      {status === "Away today" && <span className="block text-xs text-muted-foreground">{status}</span>}
    </>
  );
}
