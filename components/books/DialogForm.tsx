"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import type { ReactNode } from "react";
import { ActionForm } from "@/components/ActionForm";
import { buttonVariants } from "@/components/ui/button";
import type { ActionResult } from "@/lib/actions/auth";

/** The form inside a dialog shown from the URL: saved or cancelled, it goes back to `closeHref`. */
export function DialogForm({
  action,
  submit,
  closeHref,
  children,
  danger = false,
}: {
  action: (prev: ActionResult | undefined, form: FormData) => Promise<ActionResult>;
  submit: string;
  closeHref: string;
  children: ReactNode;
  /** The button refuses something: drawn in red. */
  danger?: boolean;
}) {
  const router = useRouter();
  return (
    <ActionForm
      submit={submit}
      primary={!danger}
      danger={danger}
      keeps
      action={async (prev, form) => {
        const r = await action(prev, form);
        if (r.ok) router.replace(closeHref, { scroll: false });
        return r;
      }}
      after={
        <Link href={closeHref} scroll={false} className={buttonVariants({ variant: "secondary" })}>
          Cancel
        </Link>
      }
    >
      <div className="grid w-full gap-4">{children}</div>
    </ActionForm>
  );
}
