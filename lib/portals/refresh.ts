import { revalidatePath } from "next/cache";
import { DASHBOARDS } from "@/lib/portals";

/** After a save that moves a dashboard's figures: all three, since a form or a student shows on more than one. */
export function refreshDashboards() {
  for (const d of Object.values(DASHBOARDS)) revalidatePath(d.href);
}
