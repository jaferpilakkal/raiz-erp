"use client";

import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { toast } from "@/components/ui/toast";
import { takeOffListAction } from "@/lib/actions/teachers";

/** "Take off the list" (T2, T3): asks once, saying which class it frees, then goes back to the list (`backHref`). */
export function TakeOffList({
  institutionId,
  staffId,
  name,
  frees,
  backHref,
}: {
  institutionId: string;
  staffId: string;
  name: string;
  /** The classes that will have no class teacher. */
  frees: string[];
  backHref: string;
}) {
  const router = useRouter();
  const [asking, setAsking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const opener = useRef<HTMLButtonElement>(null);
  return (
    <>
      <Button variant="secondary" ref={opener} pending={pending} onClick={() => setAsking(true)}>
        Take off the list
      </Button>
      {error && (
        <p role="alert" className="basis-full text-sm font-semibold text-destructive">
          {error}
        </p>
      )}
      <ConfirmDialog
        open={asking}
        onOpenChange={setAsking}
        title={`Take ${name} off the teachers list?`}
        confirm="Take off the list"
        danger
        returnFocus={opener}
        onConfirm={async () => {
          setError(null);
          setPending(true);
          try {
            const r = await takeOffListAction(institutionId, staffId);
            if (!r.ok) return setError(r.error.message);
            toast(r.message ?? "Taken off the teachers list.");
            router.replace(backHref);
          } finally {
            setPending(false);
          }
        }}
      >
        <p>
          They stay on the staff list and keep their other roles.
          {frees.length > 0 && ` ${frees.join(" and ")} will have no class teacher.`} Their remarks and leave stay on
          their record.
        </p>
      </ConfirmDialog>
    </>
  );
}
