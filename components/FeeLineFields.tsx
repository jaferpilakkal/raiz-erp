"use client";

import { Plus, RotateCcw, Trash2 } from "lucide-react";
import { useId, useState } from "react";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Tooltip } from "@/components/ui/tooltip";
import { formatMoney } from "@/lib/format";

/**
 * One fee line of screen 6 while its section is unlocked: the amount box, and for any line but tuition one remove
 * control that turns into an undo. The form still gets `remove.<key>` only while the line is marked.
 */
export function FeeLineRow({
  lineKey,
  label,
  basis,
  amount,
  removed: wasRemoved,
  tuition,
}: {
  lineKey: string;
  label: string;
  basis: string;
  amount: number;
  removed: boolean;
  tuition: boolean;
}) {
  const [removed, setRemoved] = useState(wasRemoved);
  return (
    <li className="flex flex-wrap items-center gap-2 text-sm">
      <span className={`min-w-40 flex-1 ${removed ? "text-muted-foreground line-through" : ""}`}>
        {label} <span className="text-xs text-muted-foreground">{basis}</span>
      </span>
      <input type="hidden" name={`shown.${lineKey}`} value={amount} />
      <Input
        name={`amount.${lineKey}`}
        defaultValue={amount}
        inputMode="numeric"
        required
        aria-label={`${label} amount`}
        className="w-28 text-right"
      />
      {tuition ? (
        <span className="size-8" />
      ) : (
        <>
          {removed && <input type="hidden" name={`remove.${lineKey}`} value="on" />}
          <Tooltip content={removed ? "Keep this fee" : "Remove this fee"}>
            <Button
              type="button"
              variant="icon"
              size="icon"
              aria-label={removed ? `Keep ${label}` : `Remove ${label}`}
              onClick={() => setRemoved(!removed)}
            >
              {removed ? <RotateCcw aria-hidden="true" /> : <Trash2 aria-hidden="true" />}
            </Button>
          </Tooltip>
        </>
      )}
    </li>
  );
}

type Addable = { key: string; label: string; basis: "one_time" | "monthly" | "termly"; amount: number };

/** "Add fee" of screen 6: the amount box shows the chosen fee type's own amount as its placeholder. */
export function AddFeeFields({ options, basisLabels }: { options: Addable[]; basisLabels: Record<string, string> }) {
  const [type, setType] = useState("");
  const [open, setOpen] = useState(false);
  const panel = useId();
  const own = options.find((o) => o.key === type)?.amount;
  return (
    <div className="grid gap-3 text-sm">
      <Button
        type="button"
        variant="link"
        className="w-fit font-medium"
        aria-expanded={open}
        aria-controls={panel}
        onClick={() => setOpen(!open)}
      >
        <Plus aria-hidden="true" />
        Add fee
      </Button>
      {/* hidden, not unmounted: the closed fields still go with the form, as they did inside the old disclosure */}
      <div id={panel} className={open ? "grid grid-cols-1 gap-4 sm:grid-cols-2" : "hidden"}>
        <Field label="Fee">
          <Select name="addType" value={type} onChange={(e) => setType(e.target.value)}>
            <option value="">Choose…</option>
            {options.map((ft) => (
              <option key={ft.key} value={ft.key}>
                {ft.label} ({basisLabels[ft.basis]}, {formatMoney(ft.amount)})
              </option>
            ))}
            <option value="one_off">One-off fee</option>
          </Select>
        </Field>
        <Field label="Name of a one-off fee">
          <Input name="addLabel" maxLength={60} />
        </Field>
        <Field label="A one-off fee is charged">
          <Select name="addBasis" defaultValue="one_time">
            <option value="one_time">One-time</option>
            <option value="monthly">Monthly, 10 months</option>
          </Select>
        </Field>
        <Field label="Amount">
          <Input name="addAmount" inputMode="numeric" placeholder={own === undefined ? undefined : formatMoney(own)} />
        </Field>
      </div>
    </div>
  );
}
