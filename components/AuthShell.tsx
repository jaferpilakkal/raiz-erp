import Image from "next/image";
import type { ReactNode } from "react";
import { RIBBON } from "@/lib/ribbon";

/**
 * Sign in, Forgot password and Set password: the brand panel beside the form (docs/design-system.md → Sign-in). From
 * md up the panel holds the school's photo in an arch, standing on the ribbon; on a phone only the logo, the tagline
 * and the ribbon, so the form stays near the top.
 */
export function AuthShell({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div data-density="comfortable" className="grid min-h-screen bg-card md:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
      <aside className="relative flex flex-col overflow-hidden bg-brand-deep text-white">
        {/* centred over the arch (the owner, 10 Dec 2026) */}
        <div className="flex flex-col items-center p-6 text-center md:p-8 lg:p-12">
          <Image src="/brand/logo-white.png" alt="Raiz Learning Centre" width={192} height={64} priority />
          <p className="mt-4 text-base font-medium md:mt-5 md:text-xl lg:text-2xl">Get Rooted With Raiz</p>
        </div>
        <div className="relative mt-auto hidden px-8 md:block lg:px-12">
          {/* the photo's own ground is white, so the arch is white too and the picture has no edge inside it; the arch
              shrinks on a short screen so the panel never scrolls */}
          <div className="relative mx-auto aspect-[4/5] w-[min(100%,24rem,calc((100svh-18rem)*0.8))] overflow-hidden rounded-t-full bg-white">
            <Image
              src="/brand/sign-in.webp"
              alt="Two Raiz pupils in uniform reading a book together"
              fill
              sizes="(min-width: 1280px) 384px, 40vw"
              className="object-cover object-[50%_0%] pt-[12%]"
              priority
            />
          </div>
        </div>
        <Ribbon className="relative md:-mt-12" />
      </aside>
      <main className="grid place-items-center px-6 py-8">
        <div className="flex w-full max-w-sm flex-col gap-6">
          <h1 className="text-2xl font-semibold">{title}</h1>
          {children}
        </div>
      </main>
    </div>
  );
}

/** The brand's yellow and green ribbon, as the letterhead page draws it at its foot. Decorative. */
export function Ribbon({ className = "" }: { className?: string }) {
  return (
    <svg
      viewBox={RIBBON.viewBox}
      preserveAspectRatio="none"
      aria-hidden="true"
      className={`block h-16 w-full md:h-24 ${className}`}
    >
      <path d={RIBBON.yellow} fill="none" className="stroke-brand-yellow" strokeWidth={RIBBON.stroke} />
      <path d={RIBBON.green} fill="none" className="stroke-brand-green" strokeWidth={RIBBON.stroke} />
    </svg>
  );
}
