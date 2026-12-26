import { SlidersHorizontal, X } from "lucide-react";
import { Children, isValidElement, useId, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { FilterChips, type Applied } from "@/components/ui/filter-chips";

export type { Applied };

/**
 * Labelled controls that narrow a list. It says what is applied and, only then, offers "Clear" (a link to the
 * unfiltered list). A GET form: the filters live in the URL, so the server renders the result.
 * On a phone the search stands alone over the list, and the other controls wait behind "Filters", in a sheet from the
 * foot of the screen (ADR-062): an icon beside the search, a small button beside what is on without one. One or two
 * controls, without a search, simply stand side by side. It is the same form
 * at every width: the sheet is the native `popover`, which from `md` is not a box at all.
 */
export function FilterBar({
  label,
  applied = [],
  clearHref,
  align = "center",
  search,
  searchFirst = false,
  children,
}: {
  label: string;
  applied?: Applied[];
  clearHref?: string;
  /** "end" lines a button up with the controls of labelled fields. */
  align?: "center" | "end";
  /** The field that finds by name: the last of the row, and the first thing on a phone. */
  search?: ReactNode;
  /** The search opens the row instead. */
  searchFirst?: boolean;
  children: ReactNode;
}) {
  const id = useId();
  const controls = Children.toArray(children).filter((c) => !(isValidElement(c) && c.type === "input"));
  const sheet = search !== undefined || controls.length > 2;
  // what the search found is in its own box: the button counts what its sheet holds
  const on = applied.filter((a) => a.name !== "q").length;
  // a phone names the search inside its box
  const find = search && <div className="contents sheet:[&_label>span:first-child]:sr-only">{search}</div>;
  return (
    <form
      role="search"
      aria-label={label}
      method="get"
      className={`flex flex-col gap-2 ${sheet ? "sheet:flex-row sheet:flex-wrap sheet:items-center" : ""}`}
    >
      <div
        className={`flex flex-wrap gap-2 ${align === "end" ? "items-end" : "items-center"} ${
          sheet
            ? `sheet:flex-nowrap sheet:items-end ${search ? "sheet:w-full" : ""}`
            : "max-md:grid max-md:grid-cols-2 max-md:[&_:is(select,[data-slot=date-field])]:w-full max-md:[&>*]:w-full max-md:[&>:only-of-type]:col-span-2"
        }`}
      >
        {sheet ? (
          <>
            {searchFirst && find}
            <div
              id={id}
              popover="auto"
              role="group"
              aria-label="Filters"
              data-sheet=""
              className="contents text-inherit sheet:not-open:hidden sheet:open:flex sheet:open:flex-col sheet:open:gap-4 sheet:[&_:is(select,[data-slot=date-field])]:w-full sheet:[&>*]:w-full"
            >
              <div className="hidden items-center justify-between sheet:flex">
                <p className="text-lg font-semibold text-brand-deep">Filters</p>
                <button
                  type="button"
                  popoverTarget={id}
                  popoverTargetAction="hide"
                  aria-label="Close filters"
                  className="-mr-2 grid size-11 place-items-center rounded-lg text-muted-foreground"
                >
                  <X aria-hidden="true" className="size-5" />
                </button>
              </div>
              {children}
              <Button
                type="button"
                popoverTarget={id}
                popoverTargetAction="hide"
                className="mt-2 hidden sheet:inline-flex"
              >
                Show results
              </Button>
            </div>
            {!searchFirst && find}
            <Button
              type="button"
              variant="secondary"
              popoverTarget={id}
              className={`relative hidden px-3 sheet:inline-flex ${search ? "sheet:w-11 sheet:px-0" : ""}`}
            >
              <SlidersHorizontal aria-hidden="true" className="size-5" />
              <span className={search ? "sr-only" : undefined}>Filters</span>
              {on > 0 && (
                <span
                  className={`grid min-w-5 place-items-center rounded-full bg-primary px-1 text-xs text-primary-foreground tabular-nums ${search ? "absolute -top-1.5 -right-1.5" : ""}`}
                >
                  {on}
                  <span className="sr-only"> on</span>
                </span>
              )}
            </Button>
          </>
        ) : (
          children
        )}
      </div>
      {applied.length > 0 && (
        <div className="min-w-0 sheet:flex-1">
          <FilterChips applied={applied} clearHref={clearHref} />
        </div>
      )}
    </form>
  );
}

/** The filters that are on, in the bar's order: each control's name with what it is set to, if it is. */
export const filtersOn = (all: [name: string, text: string | false | null | undefined, all?: string][]): Applied[] =>
  all.flatMap(([name, text, whole]) => (text ? [{ name, text, all: whole }] : []));
