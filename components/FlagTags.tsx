import { Empty } from "@/components/ui/empty";
import { FLAG_LABEL, type Flag } from "@/lib/applications/flags";

// two tones (docs/design-system.md → Status): amber to look at, red to act on
const LOOK = "bg-status-parent-soft text-status-parent";
const ACT = "bg-status-closed-soft text-status-closed";
const TONE: Record<Flag, string> = {
  sibling_to_verify: LOOK,
  emirates_id_expired: ACT,
  photo_missing: LOOK,
  duplicate: ACT,
};

export function FlagTags({ flags }: { flags: Flag[] }) {
  if (!flags.length) return <Empty />;
  return (
    <span className="flex flex-wrap gap-1">
      {flags.map((f) => (
        <span key={f} className={`rounded-md px-2 py-0.5 text-xs font-medium whitespace-nowrap ${TONE[f]}`}>
          {FLAG_LABEL[f]}
        </span>
      ))}
    </span>
  );
}
