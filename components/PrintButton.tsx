"use client";

/** Prints a PDF or page without leaving the page: loads it in an invisible frame, then opens the print dialog. */
export function PrintButton({
  href,
  className,
  label = "Print",
}: {
  href: string;
  className?: string;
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
    <button type="button" onClick={print} className={className}>
      {label}
    </button>
  );
}
