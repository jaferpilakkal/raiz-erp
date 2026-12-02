import { Empty } from "@/components/ui/empty";
import { formatDate, formatDateTime } from "@/lib/format";

/** A date or a moment on screen (plan §5): an ISO date gives "1 Dec 2026", a Date "14 Nov 2026, 13:05" (UAE time). */
export function DateText({ value }: { value: string | Date | null | undefined }) {
  if (value == null || value === "") return <Empty />;
  const iso = typeof value === "string" ? value : value.toISOString();
  return (
    <time dateTime={iso} className="whitespace-nowrap">
      {typeof value === "string" ? formatDate(value) : formatDateTime(value)}
    </time>
  );
}
