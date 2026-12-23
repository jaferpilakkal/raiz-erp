"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { Alert } from "@/components/ui/alert";
import { Button, buttonVariants } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { payLinkAction } from "@/lib/actions/collection";
import { formatMoney } from "@/lib/format";

/** P12's "Payment link" window on a fee account: which amount, then Raiz's own link, copied. */
export function PayLinkForm({
  enrolmentId,
  month,
  all,
  closeHref,
}: {
  enrolmentId: string;
  month: number;
  all: number;
  closeHref: string;
}) {
  const options = [
    { value: "month", label: `This month, ${formatMoney(month)}`, amount: month },
    { value: "all", label: `Everything pending, ${formatMoney(all)}`, amount: all },
  ].filter((o) => o.amount > 0);
  const [what, setWhat] = useState(options[0]!.value);
  const [made, setMade] = useState<{ url: string; copied: boolean } | string>();
  const [pending, start] = useTransition();
  const copy = () =>
    start(async () => {
      const r = await payLinkAction({ enrolmentId, what });
      if (!r.ok) return setMade(r.message);
      // a browser that will not write to the clipboard still shows the link to copy by hand
      const copied = await navigator.clipboard.writeText(r.url).then(
        () => true,
        () => false,
      );
      setMade({ url: r.url, copied });
    });

  return (
    <div className="grid gap-4 text-sm">
      {options.length > 1 && (
        <SegmentedControl
          name="what"
          legend="What the link pays"
          options={options}
          value={what}
          onChange={(value) => {
            setWhat(value);
            setMade(undefined);
          }}
        />
      )}
      {options.length === 1 && <p className="font-semibold">{options[0]!.label}</p>}
      <p>For a family that has no login yet, or asks for it on WhatsApp. It works for 30 days.</p>
      {typeof made === "string" && (
        <Alert tone="danger" refusal>
          {made}
        </Alert>
      )}
      {typeof made === "object" && (
        <Field label={made.copied ? "Link copied" : "Select and copy the link"}>
          <Input readOnly value={made.url} onFocus={(e) => e.target.select()} data-testid="pay-link" />
        </Field>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="primary" type="button" pending={pending} onClick={copy}>
          Copy the link
        </Button>
        <Link href={closeHref} scroll={false} className={buttonVariants({ variant: "secondary" })}>
          {made && typeof made === "object" ? "Close" : "Cancel"}
        </Link>
      </div>
    </div>
  );
}
