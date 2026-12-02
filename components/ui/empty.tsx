import { EMPTY } from "@/lib/format";

/** The one way to show "nothing": a muted dash that a screen reader reads as "None" (plan §5). */
export function Empty() {
  return (
    <span className="text-muted-foreground">
      <span aria-hidden="true">{EMPTY}</span>
      <span className="sr-only">None</span>
    </span>
  );
}
