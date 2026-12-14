import { formatPhone } from "@/lib/format";

const SCHOOL_PHONE = "+971509028343"; // one number for both institutions, as on the letterhead (the owner, 14 Dec 2026)

/** The parent-facing pages (form, confirmation), each under its `ParentHeader` (docs/design-system.md). */
export default function PublicLayout({ children }: { children: React.ReactNode }) {
  return (
    <div data-density="comfortable" className="min-h-screen bg-card">
      {children}
      <footer className="mx-auto max-w-5xl border-t border-border px-4 py-6 sm:px-6">
        Questions? Call the school on{" "}
        <a
          href={`tel:${SCHOOL_PHONE}`}
          className="inline-flex min-h-11 items-center font-semibold whitespace-nowrap text-primary underline underline-offset-4 hover:no-underline"
        >
          {formatPhone(SCHOOL_PHONE)}
        </a>
      </footer>
    </div>
  );
}
