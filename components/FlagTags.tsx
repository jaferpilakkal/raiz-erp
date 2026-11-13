import { FLAG_LABEL, type Flag } from "@/lib/applications/flags";

const TONE: Record<Flag, string> = {
  sibling_to_verify: "bg-yellow-100 text-yellow-900",
  emirates_id_expired: "bg-red-100 text-red-900",
  photo_missing: "bg-yellow-100 text-yellow-900",
  duplicate: "bg-red-100 text-red-900",
};

export function FlagTags({ flags }: { flags: Flag[] }) {
  if (!flags.length) return <span className="text-neutral-500">none</span>;
  return (
    <span className="flex flex-wrap gap-1">
      {flags.map((f) => (
        <span key={f} className={`rounded px-2 py-0.5 text-xs ${TONE[f]}`}>
          {FLAG_LABEL[f]}
        </span>
      ))}
    </span>
  );
}
