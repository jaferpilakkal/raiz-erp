"use client";

import Link from "next/link";
import { ActionForm } from "@/components/ActionForm";
import { Dialog } from "@/components/Dialog";
import { buttonVariants } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Textarea } from "@/components/ui/input";
import { answerRequestAction } from "@/lib/actions/leave-requests";

/** T8's window: a request is rejected only with a reason for the parent. */
export function RejectRequest({ requestId, name, closeHref }: { requestId: string; name: string; closeHref: string }) {
  return (
    <Dialog title={`Reject ${name}’s request?`} closeHref={closeHref} closeButton={false}>
      <ActionForm
        submit="Reject request"
        danger
        keeps
        closeOnSuccess={closeHref}
        action={answerRequestAction.bind(null, requestId, "reject")}
        after={
          <Link href={closeHref} scroll={false} className={buttonVariants({ variant: "secondary" })}>
            Cancel
          </Link>
        }
      >
        <div className="grid w-full gap-4">
          <Field label="Reason for the parent" required>
            <Textarea name="reason" maxLength={300} rows={3} required />
          </Field>
        </div>
      </ActionForm>
    </Dialog>
  );
}
