import { Badge } from "@/components/ui/badge";
import { Empty } from "@/components/ui/empty";
import { TERM_ROLE } from "@/components/ui/status-roles";
import type { TermState } from "@/lib/fees/terms";

/** A term's state (plan 4.5): a Badge, "Not due" as muted text with no dot, a term with nothing in it as the empty mark. */
export function TermBadge({ state }: { state: TermState }) {
  if (state === "—") return <Empty />;
  const role = TERM_ROLE[state];
  if (!role) return <span className="text-xs whitespace-nowrap text-muted-foreground">{state}</span>;
  return <Badge role={role}>{state}</Badge>;
}
