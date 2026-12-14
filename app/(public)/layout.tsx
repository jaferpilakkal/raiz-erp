import { schoolPhones } from "@/lib/db/admission-options";
import { formatPhone } from "@/lib/format";

export const dynamic = "force-dynamic"; // a number changed in Masters shows at once, and no build reads the database

/** The parent-facing pages (form, confirmation), each under its `ParentHeader` (docs/design-system.md). */
export default async function PublicLayout({ children }: { children: React.ReactNode }) {
  const phones = await schoolPhones(); // each institution's own, from Masters (the owner, 14 Dec 2026)
  return (
    <div data-density="comfortable" className="min-h-screen bg-card">
      {children}
      {phones.length > 0 && (
        <footer className="mx-auto max-w-5xl px-4 pb-6 sm:px-6">
          <div className="border-t border-border pt-6">
            <p>Questions? Call the school.</p>
            <ul className="flex flex-wrap gap-x-8">
              {phones.map((p) => (
                <li key={p.name} className="flex flex-wrap items-center gap-x-2">
                  {p.name}
                  <a
                    href={`tel:${p.phone}`}
                    className="inline-flex min-h-11 items-center font-semibold whitespace-nowrap text-primary underline underline-offset-4 hover:no-underline"
                  >
                    {formatPhone(p.phone)}
                  </a>
                </li>
              ))}
            </ul>
          </div>
        </footer>
      )}
    </div>
  );
}
