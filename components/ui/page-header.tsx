import Link from "next/link";
import type { ReactNode } from "react";
import { Count } from "@/components/ui/count";

export type Crumb = { label: string; href?: string };

/**
 * The header of every staff page (plan §7): breadcrumb, the title with its `Count` or status, a meta line, then the
 * actions. The actions follow the title in the DOM, so a keyboard reaches the title's context first; the layout
 * floats them right. One primary action, the rest secondary: the caller's job.
 */
export function PageHeader({
  title,
  breadcrumb,
  count,
  status,
  meta,
  actions,
}: {
  title: string;
  breadcrumb?: Crumb[];
  count?: ReactNode;
  status?: ReactNode;
  meta?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <header className="flex flex-col gap-2">
      {breadcrumb && breadcrumb.length > 0 && (
        <nav aria-label="Breadcrumb" className="text-xs text-subtle-foreground">
          <ol className="flex flex-wrap items-center gap-x-2">
            {breadcrumb.map((c, i) => (
              <li key={`${c.label}-${i}`} className="flex items-center gap-2">
                {i > 0 && <span aria-hidden="true">/</span>}
                {c.href ? (
                  <Link href={c.href} className="text-primary underline underline-offset-4 hover:no-underline">
                    {c.label}
                  </Link>
                ) : (
                  <span aria-current="page">{c.label}</span>
                )}
              </li>
            ))}
          </ol>
        </nav>
      )}
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
        <div className="flex min-w-0 flex-col gap-1">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <h1 className="text-2xl font-semibold tracking-tight text-brand-deep">{title}</h1>
            {count != null && <Count>{count}</Count>}
            {status}
          </div>
          {meta}
        </div>
        {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
      </div>
    </header>
  );
}
