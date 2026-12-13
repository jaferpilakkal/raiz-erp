import type { ReactNode } from "react";

/** A figure Raiz works out, shown in a field's place. */
export function Worked({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <div className="grid content-start gap-1 text-sm">
      <span className="font-semibold">{label}</span>
      <output className="flex min-h-9 items-center">{children}</output>
      {hint && <span className="text-xs text-muted-foreground">{hint}</span>}
    </div>
  );
}
