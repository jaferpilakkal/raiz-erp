import { openingPage } from "@/lib/opening";

export const dynamic = "force-static";

/** The parents' app's start (public/family.webmanifest): the logo, on its way to their home page. */
export const GET = () => openingPage("/family");
