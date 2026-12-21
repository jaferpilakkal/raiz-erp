import { redirect } from "next/navigation";
import { MENU_PAGE } from "@/lib/portals";

/** The address of the one shared Dashboard, until the portal menu (ADR-052): a saved link lands where the login lands. */
export default function OldDashboard() {
  redirect(MENU_PAGE);
}
