"use client";

import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { toast } from "@/components/ui/toast";
import { removeRouteAction } from "@/lib/actions/bus-routes";

/** "Remove route" under a route's record (R7): a workflow button, asked once. */
export function RouteRemove({ id, name, backHref }: { id: string; name: string; backHref: string }) {
  const router = useRouter();
  const [asking, setAsking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const opener = useRef<HTMLButtonElement>(null);
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Button variant="danger" ref={opener} pending={pending} onClick={() => setAsking(true)}>
        Remove route
      </Button>
      {error && (
        <p role="alert" className="basis-full text-sm font-semibold text-destructive">
          {error}
        </p>
      )}
      <ConfirmDialog
        open={asking}
        onOpenChange={setAsking}
        title={`Remove the route ${name}?`}
        confirm="Remove"
        cancel="Keep"
        danger
        returnFocus={opener}
        onConfirm={async () => {
          setError(null);
          setPending(true);
          try {
            const r = await removeRouteAction(id);
            if (!r.ok) return setError(r.error.message);
            toast("Route removed.");
            router.replace(backHref, { scroll: false });
          } catch {
            setError("Not removed. Try again; if this repeats, reload the page.");
          } finally {
            setPending(false);
          }
        }}
      >
        <p>It leaves the list. It stays in the record.</p>
      </ConfirmDialog>
    </div>
  );
}
