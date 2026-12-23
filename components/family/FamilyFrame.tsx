import { LogOut } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { Suspense, type ReactNode } from "react";
import { FamilyBell } from "@/components/family/FamilyBell";
import { FamilyNav } from "@/components/family/FamilyNav";
import { Ribbon } from "@/components/Ribbon";
import { Toaster } from "@/components/ui/toast";
import { familySignOutAction } from "@/lib/actions/family-auth";
import type { FamilyUser } from "@/lib/auth/family";

/** The frame of a signed-in parent's pages (P2): comfortable, made for the phone first. */
export function FamilyFrame({ family, children }: { family: FamilyUser; children: ReactNode }) {
  return (
    <div data-density="comfortable" className="min-h-svh bg-card [&_[data-slot=button]]:min-h-11 [&_dialog_a]:min-h-11">
      <header className="relative bg-brand-purple text-white">
        <div className="absolute inset-0 overflow-hidden">
          <Ribbon className="absolute inset-x-0 -bottom-1 h-10" />
        </div>
        <div className="relative mx-auto flex max-w-[900px] items-start justify-between gap-4 px-4 pt-4 pb-10 sm:px-6">
          <Link href="/family" className="flex min-h-11 shrink-0 items-center">
            <Image src="/brand/logo-white.png" alt="Raiz" width={144} height={48} priority className="h-10 w-auto" />
          </Link>
          <div className="grid min-w-0 justify-items-end text-sm">
            <div className="flex max-w-full items-center gap-2">
              <span className="truncate">{family.name ?? family.email}</span>
              <Suspense>
                <FamilyBell family={family} />
              </Suspense>
            </div>
            <form action={familySignOutAction}>
              <button className="flex min-h-11 items-center gap-2 font-semibold underline-offset-4 [--ring:var(--sidebar-ring)] hover:underline">
                <LogOut aria-hidden="true" className="size-4" />
                Sign out
              </button>
            </form>
          </div>
        </div>
      </header>
      <FamilyNav />
      <main className="mx-auto grid max-w-[900px] gap-6 px-4 py-5 sm:px-6">{children}</main>
      <Toaster />
    </div>
  );
}
