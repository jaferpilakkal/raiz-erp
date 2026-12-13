"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { ActionForm } from "@/components/ActionForm";
import { buttonVariants } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Textarea } from "@/components/ui/input";
import { reverseEntryAction } from "@/lib/actions/books";

/** The question before an entry is reversed (A3): why. */
export function ReverseForm({
  institutionId,
  entryId,
  closeHref,
}: {
  institutionId: string;
  entryId: string;
  closeHref: string;
}) {
  const router = useRouter();
  return (
    <ActionForm
      submit="Reverse"
      primary
      action={async (prev, form) => {
        const r = await reverseEntryAction(institutionId, prev, form);
        if (r.ok) router.replace(closeHref, { scroll: false });
        return r;
      }}
      after={
        <Link href={closeHref} scroll={false} className={buttonVariants({ variant: "secondary" })}>
          Cancel
        </Link>
      }
    >
      <div className="grid w-full gap-4">
        <input type="hidden" name="entryId" value={entryId} />
        <Field label="Reason" htmlFor="reverse-reason" required>
          <Textarea id="reverse-reason" name="reason" required maxLength={300} rows={2} />
        </Field>
        <p className="text-sm text-muted-foreground">
          The opposite entry is added today; this one stays. Then add the right one.
        </p>
      </div>
    </ActionForm>
  );
}
