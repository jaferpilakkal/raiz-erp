import { redirect } from "next/navigation";
import { MENU_PAGE } from "@/lib/portals";

export default function Home() {
  redirect(MENU_PAGE);
}
