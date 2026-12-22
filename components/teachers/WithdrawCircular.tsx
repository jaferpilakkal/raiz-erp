"use client";

import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { toast } from "@/components/ui/toast";
import { withdrawCircularAction } from "@/lib/actions/circulars";

/** "Withdraw" under a circular's record (T5, gap 9): a workflow button, asked once. */
export function WithdrawCircular({ id, title }: { id: string; title: string }) {
  const [asking, setAsking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const opener = useRef<HTMLButtonElement>(null);
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Button variant="danger" ref={opener} pending={pending} onClick={() => setAsking(true)}>
        Withdraw
      </Button>
      {error && (
        <p role="alert" className="basis-full text-sm font-semibold text-destructive">
          {error}
        </p>
      )}
      <ConfirmDialog
        open={asking}
        onOpenChange={setAsking}
        title={`Withdraw ${title}?`}
        confirm="Withdraw"
        cancel="Keep"
        danger
        returnFocus={opener}
        onConfirm={async () => {
          setError(null);
          setPending(true);
          try {
            const r = await withdrawCircularAction(id);
            if (!r.ok) return setError(r.error.message);
            toast("Circular withdrawn.");
          } catch {
            setError("Not withdrawn. Try again; if this repeats, reload the page."); // readers still see it
          } finally {
            setPending(false);
          }
        }}
      >
        <p>Readers no longer see it. It stays in the record.</p>
      </ConfirmDialog>
    </div>
  );
}
