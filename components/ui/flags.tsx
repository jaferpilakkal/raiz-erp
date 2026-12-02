import { Badge } from "@/components/ui/badge";
import { FLAG_ORDER, FLAG_ROLE } from "@/components/ui/status-roles";
import { FLAG_LABEL, type Flag } from "@/lib/applications/flags";

/**
 * The Flags cell (plan 4.5): the most severe flag by name and "+n" for the rest, the full list in the `title` (a
 * tooltip replaces it). No flags shows nothing. `withoutSibling` is for a list that has its own Sibling column.
 */
export function Flags({ flags, withoutSibling = false }: { flags: Flag[]; withoutSibling?: boolean }) {
  const shown = FLAG_ORDER.filter((f) => flags.includes(f) && !(withoutSibling && f === "sibling_to_verify"));
  if (!shown.length) return null;
  const rest = shown.length - 1;
  return (
    <span className="inline-flex items-center gap-2" title={shown.map((f) => FLAG_LABEL[f]).join(", ")}>
      <Badge role={FLAG_ROLE[shown[0]]}>{FLAG_LABEL[shown[0]]}</Badge>
      {rest > 0 && (
        <>
          <span aria-hidden="true" className="text-xs text-muted-foreground tabular-nums">
            +{rest}
          </span>
          <span className="sr-only">
            ,{" "}
            {shown
              .slice(1)
              .map((f) => FLAG_LABEL[f])
              .join(", ")}
          </span>
        </>
      )}
    </span>
  );
}
