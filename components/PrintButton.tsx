"use client";

import { Button, buttonVariants } from "@/components/ui/button";

/** Prints a PDF or page without leaving the page: loads it in an invisible frame, then opens the print dialog. */
export function PrintButton({
  href,
  variant = "primary",
  label = "Print",
}: {
  href: string;
  variant?: NonNullable<Parameters<typeof buttonVariants>[0]>["variant"];
  label?: string;
}) {
  function print() {
    document.getElementById("print-frame")?.remove();
    const frame = Object.assign(document.createElement("iframe"), { id: "print-frame", src: href, title: "Print" });
    frame.style.cssText = "position:fixed;right:0;bottom:0;width:0;height:0;border:0";
    frame.onload = () => frame.contentWindow?.print();
    document.body.append(frame);
  }
  return (
    <Button type="button" variant={variant} onClick={print}>
      {label}
    </Button>
  );
}
