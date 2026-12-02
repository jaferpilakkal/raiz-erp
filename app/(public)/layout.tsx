import Image from "next/image";

/** The parent-facing pages (form, confirmation): the brand bar above the content (docs/design-system.md). */
export default function PublicLayout({ children }: { children: React.ReactNode }) {
  return (
    <div data-density="comfortable" className="min-h-screen">
      <header className="bg-brand-deep">
        <div className="mx-auto flex max-w-4xl items-center px-4 py-4 sm:px-8">
          <Image src="/brand/logo-white.png" alt="Raiz Learning Centre" width={132} height={44} priority />
        </div>
      </header>
      {children}
    </div>
  );
}
