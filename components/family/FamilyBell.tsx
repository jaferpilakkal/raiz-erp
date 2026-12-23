import { Bell } from "@/components/Bell";
import { openFamilyBellItemAction } from "@/lib/actions/family-bell";
import { today } from "@/lib/db/applications";
import { familyBell } from "@/lib/db/family/bell";
import { formatClock, formatDate } from "@/lib/format";

/** The bell beside the family's name (P9). Streamed in after the page: it is worked out from the records. */
export async function FamilyBell({ family }: { family: { familyId: string } }) {
  const items = await familyBell(family);
  const day = today();
  return (
    <div className="[&>div>button]:size-11 [&>div>button]:[--ring:var(--sidebar-ring)]">
      <Bell
        below
        title="New for you"
        empty="Nothing new yet."
        openItem={openFamilyBellItemAction}
        items={items.map(({ key, text, at, fresh }) => ({
          key,
          text,
          fresh,
          when: `${today(at) === day ? `Today, ${formatClock(at).replace(/^0/, "")}` : formatDate(today(at))}${fresh ? "" : ", read"}`,
        }))}
      />
    </div>
  );
}
