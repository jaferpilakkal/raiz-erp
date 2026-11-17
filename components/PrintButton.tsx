"use client";

/** Prints a PDF without leaving the page: loads it in an invisible frame, then opens the browser's print dialog. */
export function PrintButton({ href, className }: { href: string; className?: string }) {
  function print() {
    document.getElementById("print-frame")?.remove();
    const frame = Object.assign(document.createElement("iframe"), { id: "print-frame", src: href, title: "Print" });
    frame.style.cssText = "position:fixed;right:0;bottom:0;width:0;height:0;border:0";
    frame.onload = () => frame.contentWindow?.print();
    document.body.append(frame);
  }
  return (
    <button type="button" onClick={print} className={className}>
      Print
    </button>
  );
}
