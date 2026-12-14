import Image from "next/image";
import type { ReactNode } from "react";
import { Ribbon } from "@/components/Ribbon";

/** The head of a parent's page: the logo, the page's title (`children`), the brand's pupils and its ribbon. */
export function ParentHeader({ children }: { children: ReactNode }) {
  return (
    <header className="relative overflow-hidden bg-brand-purple text-white">
      <Ribbon className="absolute inset-x-0 -bottom-1 h-16 md:h-28" />
      <div className="relative mx-auto flex h-56 max-w-5xl justify-between gap-8 px-4 pt-6 sm:px-6 md:h-64 md:pt-8">
        <div className="grid content-start gap-1">
          <Image
            src="/brand/logo-white.png"
            alt="Raiz Learning Centre"
            width={144}
            height={48}
            priority
            className="mb-4 h-10 w-auto md:mb-6 md:h-12"
          />
          {children}
        </div>
        <Image
          src="/brand/pupils.webp"
          alt=""
          width={1400}
          height={968}
          sizes="(min-width: 768px) 20rem, 11rem"
          priority
          className="absolute right-0 bottom-0 h-auto w-44 md:static md:w-80 md:self-end"
        />
      </div>
    </header>
  );
}
