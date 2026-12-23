import { LogOut } from "lucide-react";
import { Bell } from "@/components/Bell";
import { logoutAction } from "@/lib/actions/auth";
import { openBellItemAction } from "@/lib/actions/bell";
import type { SessionUser } from "@/lib/auth";
import { bell } from "@/lib/db/bell";
import { formatDateTime } from "@/lib/format";

/**
 * The bell of a signed-in page, in the staff frame and on the menu page. Streamed in after the page (wrap it in
 * Suspense): it is worked out from every record it is about. `below`: its list opens under a top bar.
 */
export async function StaffBell({ user, below = false }: { user: SessionUser; below?: boolean }) {
  const items = await bell(user);
  return (
    <Bell
      openItem={openBellItemAction}
      below={below}
      items={items.map(({ key, text, at, fresh }) => ({ key, text, when: formatDateTime(at), fresh }))}
    />
  );
}

/** Sign out, as the account menu holds it. */
export function SignOut() {
  return (
    <form action={logoutAction}>
      <button className="flex w-full items-center gap-2 rounded-md px-3 py-2 text-sm font-semibold text-white hover:bg-sidebar-accent">
        <LogOut aria-hidden="true" className="size-4" />
        Sign out
      </button>
    </form>
  );
}
