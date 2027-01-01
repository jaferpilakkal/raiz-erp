import { Suspense } from "react";
import { InstitutionTones } from "@/components/ui/institution-name";
import { Toaster } from "@/components/ui/toast";
import { RefreshOnReturn } from "@/components/RefreshOnReturn";
import { SignOut, StaffBell } from "@/components/StaffBell";
import { StaffNav } from "@/components/StaffNav";
import { requireUser } from "@/lib/auth";
import { roleText } from "@/lib/authz";
import { today } from "@/lib/db/applications";
import { institutionTones } from "@/lib/db/institutions";
import { menuCounts } from "@/lib/db/menu";
import { myClasses } from "@/lib/db/teachers/classes";
import { landing, portalsOf } from "@/lib/portals";

/** The frame of every staff page: the sidebar of the portal one is in (ADR-052), and the page beside it. */
export default async function StaffLayout({ children }: { children: React.ReactNode }) {
  const user = await requireUser();
  // which portals and links a login has is read from the permission table, in one place: lib/portals
  const [counts, classes] = await Promise.all([menuCounts(user), myClasses(user, today())]);
  const portals = portalsOf(user, counts, classes);

  return (
    <div
      data-density="dense"
      className="flex-1 lg:grid lg:grid-cols-[14.5rem_minmax(0,1fr)] lg:bg-[linear-gradient(to_right,var(--sidebar)_14.5rem,transparent_14.5rem)]"
    >
      <a
        href="#content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded-lg focus:bg-card focus:px-4 focus:py-2"
      >
        Skip to content
      </a>
      <StaffNav
        portals={portals}
        home={landing(portals)}
        bell={
          <Suspense fallback={null}>
            <StaffBell user={user} />
          </Suspense>
        }
        name={user.fullName}
        role={roleText(user)}
        signOut={<SignOut />}
      />
      <main id="content" className="min-w-0 px-4 pt-5 pb-[calc(var(--tabs)+1.5rem)] sm:px-6 lg:px-8 lg:py-7">
        <InstitutionTones tones={await institutionTones(user)}>{children}</InstitutionTones>
      </main>
      <Toaster />
      <RefreshOnReturn />
    </div>
  );
}
