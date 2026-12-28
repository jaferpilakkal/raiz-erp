import { LogOut } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { Suspense, type ReactNode } from "react";
import { FamilyBell } from "@/components/family/FamilyBell";
import { FamilyNav } from "@/components/family/FamilyNav";
import { Ribbon } from "@/components/Ribbon";
import { AccountMenu } from "@/components/StaffNav";
import { RefreshOnReturn } from "@/components/RefreshOnReturn";
import { Toaster } from "@/components/ui/toast";
import { familySignOutAction } from "@/lib/actions/family-auth";
import type { FamilyUser } from "@/lib/auth/family";

/**
 * The frame of a signed-in parent's pages (P2): comfortable, made for the phone first. Below `lg` it is an app's
 * (ADR-062): a bar that stays at the top, with Sign out behind the initials, and the menu at the foot of the screen.
 */
export function FamilyFrame({ family, children }: { family: FamilyUser; children: ReactNode }) {
  const name = family.name ?? family.email;
  const signOut = (
    <form action={familySignOutAction}>
      <button className="flex min-h-11 items-center gap-2 font-semibold underline-offset-4 [--ring:var(--sidebar-ring)] hover:underline">
        <LogOut aria-hidden="true" className="size-4" />
        Sign out
      </button>
    </form>
  );
  return (
    <div
      data-density="comfortable"
      className="flex-1 bg-card max-md:bg-background [&_[data-slot=button]]:min-h-11 [&_dialog_a]:min-h-11"
    >
      <header
        data-topbar=""
        className="relative bg-brand-purple text-white max-lg:sticky max-lg:top-(--inset-top) max-lg:z-30 max-lg:bg-brand-deep"
      >
        <div className="absolute inset-0 overflow-hidden max-lg:hidden">
          <Ribbon className="absolute inset-x-0 -bottom-1 h-10" />
        </div>
        <div className="relative mx-auto flex max-w-[900px] items-center justify-between gap-4 px-4 max-lg:h-14 sm:px-6 lg:items-start lg:pt-4 lg:pb-10">
          <Link href="/family" className="flex min-h-11 shrink-0 items-center">
            <Image
              src="/brand/logo-white.png"
              alt="Raiz"
              width={144}
              height={48}
              priority
              className="h-9 w-auto lg:h-10"
            />
          </Link>
          <div className="flex min-w-0 items-center gap-1 text-sm lg:grid lg:justify-items-end lg:gap-0">
            <div className="flex max-w-full items-center gap-2">
              <span className="truncate max-lg:hidden">{name}</span>
              <Suspense>
                <FamilyBell family={family} />
              </Suspense>
            </div>
            <div className="lg:hidden">
              <AccountMenu bar name={name} role={family.email} signOut={signOut} />
            </div>
            <div className="max-lg:hidden">{signOut}</div>
          </div>
        </div>
      </header>
      <FamilyNav />
      <main className="mx-auto grid max-w-[900px] gap-6 px-4 pt-5 pb-[calc(var(--tabs)+1.25rem)] sm:px-6">
        {children}
      </main>
      <Toaster />
      <RefreshOnReturn />
    </div>
  );
}
