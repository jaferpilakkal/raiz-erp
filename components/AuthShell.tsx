import Image from "next/image";
import type { ReactNode } from "react";

/** Sign in, Forgot password and Set password: the brand panel beside the form (docs/design-system.md → Sign-in). */
export function AuthShell({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div data-density="comfortable" className="grid min-h-screen bg-card md:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
      <aside className="flex flex-col justify-between overflow-hidden bg-brand-deep text-white">
        <div className="px-6 pt-6 md:px-12 md:pt-12">
          <Image src="/brand/logo-white.png" alt="Raiz Learning Centre" width={156} height={52} priority />
          <p className="mt-6 max-w-[20ch] text-lg font-medium md:mt-14 md:text-2xl">
            Admissions, students and fees for Raiz Buds and Raiz Junior Scholar.
          </p>
        </div>
        <Ribbon />
      </aside>
      <main className="grid place-items-center px-6 py-10">
        <div className="flex w-full max-w-sm flex-col gap-6">
          <h1 className="text-2xl font-semibold">{title}</h1>
          {children}
        </div>
      </main>
    </div>
  );
}

/** The brand's yellow and green ribbon (Raiz brand book). Decorative. */
export function Ribbon({ className = "" }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 600 120"
      preserveAspectRatio="none"
      aria-hidden="true"
      className={`block h-16 w-full md:h-24 ${className}`}
    >
      <path
        d="M0 70 C120 30 220 110 340 70 S520 20 600 50"
        fill="none"
        className="stroke-brand-yellow"
        strokeWidth="18"
      />
      <path
        d="M0 98 C140 62 240 128 360 92 S520 52 600 78"
        fill="none"
        className="stroke-brand-green"
        strokeWidth="18"
      />
    </svg>
  );
}
