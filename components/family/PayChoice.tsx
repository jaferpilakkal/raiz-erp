"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { formatMoney } from "@/lib/format";

/** Fees (P4), under an institution's table: "This month" or "Everything pending", and "Pay AED n now". */
export function PayChoice({
  institutionId,
  institutionName,
  month,
  all,
}: {
  institutionId: string;
  institutionName: string;
  month: number;
  all: number;
}) {
  const [what, setWhat] = useState(month > 0 ? "month" : "all");
  const options = [
    { value: "month", label: `This month, ${formatMoney(month)}`, amount: month },
    { value: "all", label: `Everything pending, ${formatMoney(all)}`, amount: all },
  ].filter((o) => o.amount > 0);
  const chosen = options.find((o) => o.value === what) ?? options[0]!;
  return (
    <form
      action="/family/pay"
      className="mt-4 grid justify-items-start gap-3 [&_label]:min-h-11"
      data-testid="pay-choice"
    >
      <input type="hidden" name="institution" value={institutionId} />
      <SegmentedControl
        name="what"
        legend={`What to pay ${institutionName}`}
        options={options}
        value={chosen.value}
        onChange={setWhat}
      />
      <Button variant="primary">Pay {formatMoney(chosen.amount)} now</Button>
    </form>
  );
}
