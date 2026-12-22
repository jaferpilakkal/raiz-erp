"use client";

import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { toast } from "@/components/ui/toast";
import { removeBusAction } from "@/lib/actions/transport";

/** "Remove bus" (R6, gap 13): a workflow button, asked once. */
export function RemoveBus({ id, number, backHref }: { id: string; number: string; backHref: string }) {
  const router = useRouter();
  const [asking, setAsking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const opener = useRef<HTMLButtonElement>(null);
  return (
    <>
      <Button variant="danger" ref={opener} pending={pending} onClick={() => setAsking(true)}>
        Remove bus
      </Button>
      {error && (
        <p role="alert" className="basis-full text-sm font-semibold text-destructive">
          {error}
        </p>
      )}
      <ConfirmDialog
        open={asking}
        onOpenChange={setAsking}
        title={`Remove ${number}?`}
        confirm="Remove"
        cancel="Keep"
        danger
        returnFocus={opener}
        onConfirm={async () => {
          setError(null);
          setPending(true);
          try {
            const r = await removeBusAction(id);
            if (!r.ok) return setError(r.error.message);
            toast("Bus removed.");
            router.replace(backHref);
          } catch {
            setError("Not removed. Try again; if this repeats, reload the page.");
          } finally {
            setPending(false);
          }
        }}
      >
        <p>Its routes without students go with it. It stays in the record.</p>
      </ConfirmDialog>
    </>
  );
}
