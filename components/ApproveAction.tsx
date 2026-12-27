"use client";

import Link from "next/link";
import { useActionState, useEffect, useRef, type ReactNode } from "react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toast";
import type { ActionResult } from "@/lib/actions/auth";

/**
 * Approve on screen 6. While `blocked` (the admission number is not confirmed) the button is disabled and says why,
 * with a link to Details; the server refuses the same case. The toast says what approval made; it is raised when the
 * action returns, because a success revalidates the page and removes this form.
 */
export function ApproveAction({
  action,
  blocked,
  detailsHref,
  total,
  children,
}: {
  action: (prev: ActionResult | undefined, form: FormData) => Promise<ActionResult>;
  blocked: string | null;
  detailsHref?: string;
  /** What is being approved, "AED 24,000": beside the button where a phone keeps it at the foot (`data-dock`). */
  total: string;
  children?: ReactNode;
}) {
  const [state, run, pending] = useActionState(async (prev: ActionResult | undefined, form: FormData) => {
    const result = await action(prev, form);
    if (result.ok) toast("Approved. Admission letter v1 is ready.");
    return result;
  }, undefined);
  const alert = useRef<HTMLDivElement>(null);
  useEffect(() => alert.current?.focus(), [state]);
  return (
    <form action={run} className="flex flex-col gap-3 text-sm">
      {children}
      <div data-dock="" data-lead="Total fee" data-figure={total} className="grid">
        <Button pending={pending} disabled={blocked !== null} aria-describedby={blocked ? "approve-why" : undefined}>
          Approve
        </Button>
      </div>
      {blocked && (
        <p id="approve-why" className="text-xs text-muted-foreground">
          {blocked}
          {detailsHref && (
            <>
              {" "}
              <Link href={detailsHref} prefetch={false} className="text-primary underline underline-offset-4">
                Go to Details
              </Link>
            </>
          )}
        </p>
      )}
      {state?.ok === false && (
        <Alert tone="danger" refusal ref={alert}>
          {state.error.message}
        </Alert>
      )}
    </form>
  );
}
