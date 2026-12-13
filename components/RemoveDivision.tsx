"use client";

import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { toast } from "@/components/ui/toast";
import { removeDivisionAction } from "@/lib/actions/divisions";

/**
 * "Remove division" on the division record (the owner, 8 Dec 2026): asks once, then removes it and goes back to the
 * list (`backHref`). A division with a student, enrolled or withdrawn, is refused by the workflow, and the refusal
 * shows beside the button.
 */
export function RemoveDivision({ id, name, backHref }: { id: string; name: string; backHref: string }) {
  const router = useRouter();
  const [asking, setAsking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const opener = useRef<HTMLButtonElement>(null);
  return (
    <>
      <Button variant="danger" ref={opener} pending={pending} onClick={() => setAsking(true)}>
        Remove division
      </Button>
      {error && (
        <p role="alert" className="basis-full text-sm font-semibold text-destructive">
          {error}
        </p>
      )}
      <ConfirmDialog
        open={asking}
        onOpenChange={setAsking}
        title={`Remove division ${name}?`}
        confirm="Remove"
        cancel="Keep"
        danger
        returnFocus={opener}
        onConfirm={async () => {
          setError(null);
          setPending(true);
          try {
            const r = await removeDivisionAction(id);
            if (!r.ok) return setError(r.error.message);
            toast(r.message ?? "Division removed.");
            router.replace(backHref);
          } finally {
            setPending(false);
          }
        }}
      >
        <p>A division is removed only while no student, enrolled or withdrawn, is in it.</p>
      </ConfirmDialog>
    </>
  );
}
