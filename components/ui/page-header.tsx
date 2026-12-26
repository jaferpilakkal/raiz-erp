import { ChevronLeft, Plus } from "lucide-react";
import Link from "next/link";
import type { ComponentProps, ReactNode } from "react";
import { LinkPending } from "@/components/LinkPending";
import { buttonVariants } from "@/components/ui/button";
import { Count } from "@/components/ui/count";

export type Crumb = { label: string; href?: string };

/**
 * The header of every staff page (plan §7): breadcrumb, the title with its `Count` or status, a meta line, then the
 * actions. The actions follow the title in the DOM, so a keyboard reaches the title's context first; the layout
 * floats them right. One primary action, the rest secondary: the caller's job. On a phone the breadcrumb is the way
 * back, to the last page it names: an installed app has no back button of its own.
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
  const back = breadcrumb?.findLastIndex((c) => c.href) ?? -1;
  return (
    <header className="flex flex-col gap-2">
      {breadcrumb && breadcrumb.length > 0 && (
        <nav aria-label="Breadcrumb" className="text-xs text-subtle-foreground">
          <ol className="flex flex-wrap items-center gap-x-2">
            {breadcrumb.map((c, i) => (
              <li
                key={`${c.label}-${i}`}
                className={`flex items-center gap-2 ${back >= 0 && i !== back ? "max-md:hidden" : ""}`}
              >
                {i > 0 && (
                  <span aria-hidden="true" className={i === back ? "max-md:hidden" : undefined}>
                    /
                  </span>
                )}
                {c.href ? (
                  <Link
                    href={c.href}
                    className="text-primary underline underline-offset-4 hover:no-underline max-md:-my-2 max-md:-ml-1 max-md:inline-flex max-md:min-h-11 max-md:items-center max-md:gap-1 max-md:pr-3 max-md:text-sm max-md:font-semibold max-md:no-underline"
                  >
                    <ChevronLeft aria-hidden="true" className="size-5 md:hidden" />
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
        <div className="flex min-w-0 flex-col gap-1 max-md:grow max-md:basis-32">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <h1 className="text-2xl font-semibold tracking-tight text-brand-deep">{title}</h1>
            {count != null && <Count>{count}</Count>}
            {status}
          </div>
          {meta}
        </div>
        {/* where they stand on a phone: `data-actions`, app/globals.css */}
        {actions && (
          <div data-actions="" className="flex flex-wrap items-center gap-2">
            {actions}
          </div>
        )}
      </div>
    </header>
  );
}

/**
 * What a list's page adds: "+ Add staff". On a phone the + stands alone beside the title, and the words are its name. A
 * page with two of them, or about one person, keeps its words: a plain link in `buttonVariants()`.
 */
export function AddLink({
  plus,
  children,
  ...link
}: Omit<ComponentProps<typeof Link>, "className"> & {
  /** "phone": the + is a phone's alone, where the page's drawing has none. */
  plus?: "phone";
}) {
  return (
    <Link data-compact="" className={`${buttonVariants()} max-md:size-11 max-md:px-0`} {...link}>
      <Plus aria-hidden="true" className={`size-4 max-md:size-5 ${plus ? "md:hidden" : ""}`} />
      <span className="max-md:sr-only">{children}</span>
      <LinkPending />
    </Link>
  );
}
