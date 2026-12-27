"use client";

import { useId, useRef, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";

/** A button that shows or hides a panel under it (a form that is not needed until asked for). */
export function Disclosure({
  label,
  icon,
  variant = "secondary",
  size,
  testId,
  className,
  panelClassName,
  children,
}: {
  label: string;
  icon?: ReactNode;
  variant?: "primary" | "secondary" | "ghost" | "danger";
  size?: "sm" | "md";
  testId?: string;
  className?: string;
  panelClassName?: string;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const panel = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  return (
    <div
      className={className}
      data-testid={testId}
      onKeyDown={(e) => {
        if (e.key !== "Escape" || !open) return; // Escape folds the panel and returns focus to its button
        setOpen(false);
        trigger.current?.focus();
      }}
    >
      <Button
        ref={trigger}
        type="button"
        variant={variant}
        size={size}
        aria-expanded={open}
        aria-controls={panel}
        onClick={() => setOpen((o) => !o)}
      >
        {/* on a phone the open panel has the button's own words on what sends it: the button is the way out */}
        <span className={open ? "contents max-md:hidden" : "contents"}>
          {icon}
          {label}
        </span>
        {open && <span className="md:hidden">Cancel</span>}
      </Button>
      {open && (
        <div id={panel} className={panelClassName}>
          {children}
        </div>
      )}
    </div>
  );
}
