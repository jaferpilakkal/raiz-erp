/**
 * A number format with what it will give next (plan §5): line 1 the next real number, line 2 "Format" and the template and the
 * first number, monospaced and muted. `next` is null when the format has no numbers left.
 */
export function NumberFormat({ next, template, first }: { next: string | null; template: string; first?: number }) {
  return (
    <span>
      <span className="block">{next ?? "No numbers left in this format: set a longer one."}</span>
      <span className="block font-mono text-xs font-normal text-muted-foreground">
        Format {template}
        {first != null && `, starts at ${first}`}
      </span>
    </span>
  );
}
