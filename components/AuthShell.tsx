import Image from "next/image";
import type { ReactNode } from "react";
import { Ribbon } from "@/components/Ribbon";

/**
 * Sign in, Forgot password and Set password: the brand panel beside the form (docs/design-system.md → Sign-in). The
 * brand's own pupils, Raiz Buds in green and Junior Scholars in purple, stand in front of the ribbon; on a phone the panel
 * is a band across the top.
 */
export function AuthShell({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div data-density="comfortable" className="min-h-svh bg-card md:grid md:grid-cols-[minmax(0,11fr)_minmax(0,9fr)]">
      <aside className="relative flex h-60 flex-col overflow-hidden bg-brand-purple px-6 pt-6 text-white md:h-auto md:px-12 md:pt-12 xl:px-16">
        <Image
          src="/brand/logo-white.png"
          alt="Raiz Learning Centre"
          width={168}
          height={56}
          priority
          className="h-10 w-auto self-start md:h-14"
        />
        <p className="relative mt-5 text-display tracking-tight md:mt-[clamp(1.75rem,7svh,4.5rem)]">
          Get Rooted <br />
          with <strong className="font-semibold text-brand-yellow">Raiz!</strong>
        </p>
        <Ribbon className="absolute inset-x-0 bottom-2 h-16 md:bottom-[7%] md:h-[clamp(6rem,17svh,10.5rem)]" />
        <Image
          src="/brand/pupils.webp"
          alt="Four Raiz pupils, the younger two in green uniforms and the older two in purple"
          width={1400}
          height={968}
          sizes="(min-width: 768px) 50vw, 224px"
          priority
          className="absolute -right-1 bottom-0 h-auto w-56 md:relative md:right-auto md:mt-auto md:ml-auto md:w-[min(100%,78svh)]"
        />
      </aside>
      <main className="grid place-items-center px-6 py-10">
        <div className="flex w-full max-w-sm flex-col gap-6">
          <h1 className="text-2xl font-semibold text-brand-deep">{title}</h1>
          {children}
        </div>
      </main>
    </div>
  );
}
