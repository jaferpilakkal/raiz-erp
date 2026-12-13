/** The parent-facing pages (form, confirmation), each under its `ParentHeader` (docs/design-system.md). */
export default function PublicLayout({ children }: { children: React.ReactNode }) {
  return (
    <div data-density="comfortable" className="min-h-screen bg-card">
      {children}
    </div>
  );
}
