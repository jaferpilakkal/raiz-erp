import { openingPage } from "@/lib/opening";
import { MENU_PAGE } from "@/lib/portals";

export const dynamic = "force-static";

/** The staff app's start: the logo, on its way to the menu page (which sends on to sign-in, or to a login's one portal). */
export const GET = () => openingPage(MENU_PAGE);
