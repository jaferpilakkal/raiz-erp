// The frame of a payment link's pages: the school's head, no menu and no name, since nobody is signed in.
import Image from "next/image";
import type { ReactNode } from "react";
import { Ribbon } from "@/components/Ribbon";
import { Toaster } from "@/components/ui/toast";

export function LinkFrame({ children }: { children: ReactNode }) {
  return (
    <div data-density="comfortable" className="min-h-svh bg-card [&_[data-slot=button]]:min-h-11">
      <header className="relative overflow-hidden bg-brand-purple text-white">
        <Ribbon className="absolute inset-x-0 -bottom-1 h-10" />
        <div className="relative mx-auto flex max-w-[900px] px-4 pt-4 pb-10 sm:px-6">
          <Image src="/brand/logo-white.png" alt="Raiz" width={144} height={48} priority className="h-10 w-auto" />
        </div>
      </header>
      <main className="mx-auto grid max-w-[900px] gap-6 px-4 py-5 sm:px-6">{children}</main>
      <Toaster />
    </div>
  );
}

/** One and the same page for a link that is old, unknown or another's. */
export function LinkGone() {
  return (
    <LinkFrame>
      <h1 className="text-2xl font-semibold text-brand-deep">This link does not work</h1>
      <p className="text-muted-foreground">Ask the school office for a new one.</p>
    </LinkFrame>
  );
}
