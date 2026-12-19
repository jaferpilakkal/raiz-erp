"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Field } from "@/components/ui/field";
import { Select } from "@/components/ui/select";
import { toast } from "@/components/ui/toast";
import type { ActionResult } from "@/lib/actions/auth";

/** Masters › Fee structure: copy another institution's fees for this year. Asks once, in a dialog, before copying. */
export function CopyFees({
  action,
  from,
  into,
  year,
}: {
  action: (prev: ActionResult | undefined, form: FormData) => Promise<ActionResult>;
  from: { id: string; name: string }[];
  /** The institution that receives the fees, for the question. */
  into: string;
  /** The academic year copied, as shown in the picker. */
  year: string;
}) {
  const router = useRouter();
  const [source, setSource] = useState(from[0]?.id ?? "");
  const [asking, setAsking] = useState(false);
  const [pending, setPending] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [left, setLeft] = useState<string | null>(null); // what was not copied stays on the page, a toast would not
  const opener = useRef<HTMLButtonElement>(null);
  const name = from.find((i) => i.id === source)?.name ?? "";
  return (
    <div className="flex flex-wrap items-center gap-3" data-testid="copy-fees">
      <Button variant="secondary" size="sm" ref={opener} pending={pending} onClick={() => setAsking(true)}>
        Copy fees from another institution
      </Button>
      {problem && (
        <Alert tone="danger" refusal>
          {problem}
        </Alert>
      )}
      {left && <Alert tone="warning">{left}</Alert>}
      <ConfirmDialog
        open={asking}
        onOpenChange={setAsking}
        title="Copy fees?"
        confirm="Copy"
        cancel="Cancel"
        returnFocus={opener}
        onConfirm={async () => {
          setProblem(null);
          setLeft(null);
          setPending(true);
          try {
            const form = new FormData();
            form.set("fromInstitutionId", source);
            const r = await action(undefined, form);
            if (!r.ok) setProblem(r.error.message);
            else if (r.message) setLeft(r.message);
            else toast("Done.");
          } finally {
            setPending(false);
            router.refresh();
          }
        }}
      >
        <div className="flex flex-col gap-3">
          <Field label="Copy fees from">
            <Select name="fromInstitutionId" value={source} onChange={(e) => setSource(e.target.value)}>
              {from.map((i) => (
                <option key={i.id} value={i.id}>
                  {i.name}
                </option>
              ))}
            </Select>
          </Field>
          <p>
            Copies the fees of {name} for {year} into {into}. It replaces nothing: if {into} already has fees for {year}
            , nothing is copied.
          </p>
        </div>
      </ConfirmDialog>
    </div>
  );
}
