import Image from "next/image";
import Link from "next/link";
import { Suspense } from "react";
import { LinkPending } from "@/components/LinkPending";
import { RefreshOnReturn } from "@/components/RefreshOnReturn";
import { Ribbon } from "@/components/Ribbon";
import { SignOut, StaffBell } from "@/components/StaffBell";
import { AccountMenu } from "@/components/StaffNav";
import { InstitutionTones } from "@/components/ui/institution-name";
import { Toaster } from "@/components/ui/toast";
import { requireUser } from "@/lib/auth";
import { roleText } from "@/lib/authz";
import { institutionTones } from "@/lib/db/institutions";
import { MENU_PAGE } from "@/lib/portals";

/**
 * The frame of the menu page (ADR-052, N1): no sidebar, since no portal is chosen yet. The logo, the bell and the
 * account menu stand on a bar across the top, as they stand in the sidebar on every staff page.
 */
export default async function MenuLayout({ children }: { children: React.ReactNode }) {
  const user = await requireUser();
  return (
    <div data-density="dense" className="flex-1">
      <a
        href="#content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded-lg focus:bg-card focus:px-4 focus:py-2"
      >
        Skip to content
      </a>
      <header className="relative bg-sidebar text-sidebar-foreground [--ring:var(--sidebar-ring)]">
        <div className="flex items-center gap-3 px-4 py-2 sm:px-6 lg:px-8 lg:py-3">
          <Link prefetch={false} href={MENU_PAGE} className="mr-auto rounded-md">
            <Image
              src="/brand/logo-deep.png"
              alt="Raiz Learning Centre"
              width={126}
              height={42}
              priority
              className="max-lg:h-9 max-lg:w-auto"
            />
            <LinkPending />
          </Link>
          <Suspense fallback={null}>
            <StaffBell user={user} below />
          </Suspense>
          <AccountMenu bar name={user.fullName} role={roleText(user)} signOut={<SignOut />} />
        </div>
        <Ribbon thin className="h-4" />
      </header>
      <main id="content" className="px-4 pt-5 pb-[calc(var(--tabs)+1.5rem)] sm:px-6 lg:px-8 lg:py-7">
        <InstitutionTones tones={await institutionTones(user)}>{children}</InstitutionTones>
      </main>
      <Toaster />
      <RefreshOnReturn />
    </div>
  );
}
