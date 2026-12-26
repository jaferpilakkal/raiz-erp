"use client";

import { ChevronDown, Download } from "lucide-react";
import { DropdownMenu } from "radix-ui";
import { Button } from "@/components/ui/button";
import { FORMAT_LABEL, FORMATS } from "@/lib/export/formats";

/**
 * A list's **Export**: one button that opens a menu of the three files (CSV, Excel, PDF), each a download of the list
 * as filtered. `href` is the list's export route with its filters; the menu adds `format`. A phone shows its icon alone.
 */
export function ExportMenu({ href }: { href: string }) {
  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger asChild>
        <Button
          type="button"
          variant="secondary"
          data-testid="export"
          data-compact=""
          className="max-md:size-11 max-md:px-0"
        >
          <Download aria-hidden="true" className="size-5 md:hidden" />
          <span className="max-md:sr-only">Export</span>
          <ChevronDown aria-hidden="true" className="max-md:hidden" />
        </Button>
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content
          align="end"
          sideOffset={6}
          className="z-50 min-w-32 rounded-lg border bg-popover p-1 text-sm text-popover-foreground shadow-[var(--shadow-menu)]"
        >
          {FORMATS.map((f) => (
            <DropdownMenu.Item key={f} asChild>
              <a
                href={`${href}${href.includes("?") ? "&" : "?"}format=${f}`}
                data-testid={`export-${f}`}
                className="block rounded-md px-3 py-2 outline-none data-[highlighted]:bg-muted"
              >
                {FORMAT_LABEL[f]}
              </a>
            </DropdownMenu.Item>
          ))}
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}
