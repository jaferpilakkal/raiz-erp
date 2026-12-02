import { Empty } from "@/components/ui/empty";
import { Tag } from "@/components/ui/tag";
import { Tooltip } from "@/components/ui/tooltip";

/**
 * Names in a table cell or a list row: up to three as tags; more than that (or `count`) as "9 grades", the names in a
 * tooltip. `noun` is the singular ("grade"). No names show the empty mark.
 */
export function NameList({ names, noun, count = false }: { names: string[]; noun: string; count?: boolean }) {
  if (names.length === 0) return <Empty />;
  if (!count && names.length <= 3)
    return (
      <span className="inline-flex flex-wrap gap-1">
        {names.map((n) => (
          <Tag key={n}>{n}</Tag>
        ))}
      </span>
    );
  return (
    <Tooltip content={names.join(", ")}>
      <span tabIndex={0} className="cursor-default text-sm underline decoration-dotted underline-offset-4">
        {names.length} {noun}
        {names.length === 1 ? "" : "s"}
      </span>
    </Tooltip>
  );
}
