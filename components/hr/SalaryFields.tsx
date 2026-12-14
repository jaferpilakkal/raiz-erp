"use client";

import { Plus } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Money } from "@/components/ui/money";

type Allowance = { id: string; name: string; amount?: number };

/**
 * A salary in whole dirhams: basic, each allowance of HR's list (0 if none), and the total as it is typed. "Add
 * allowance" names a kind the list does not have yet.
 */
export function SalaryFields({ basic, allowances }: { basic?: number; allowances: Allowance[] }) {
  const [total, setTotal] = useState(() => (basic ?? 0) + allowances.reduce((s, a) => s + (a.amount ?? 0), 0));
  const [adding, setAdding] = useState(false);
  const money = { inputMode: "numeric", maxLength: 7, "data-amount": true } as const;
  return (
    <div
      className="grid gap-4 sm:grid-cols-2"
      onInput={(e) =>
        setTotal(
          [...e.currentTarget.querySelectorAll<HTMLInputElement>("[data-amount]")].reduce(
            (sum, i) => sum + (/^\d{1,7}$/.test(i.value.trim()) ? Number(i.value) : 0),
            0,
          ),
        )
      }
    >
      <Field label="Basic salary" required>
        <Input name="basic" defaultValue={basic} {...money} required />
      </Field>
      {allowances.map((a) => (
        <Field key={a.id} label={`${a.name} allowance, 0 if none`} required>
          <Input name={`allowance.${a.id}`} defaultValue={a.amount} {...money} required />
        </Field>
      ))}
      {adding && (
        <>
          <Field label="New allowance" hint="It joins the list in HR setup" required>
            <Input name="newAllowance" maxLength={80} required autoFocus />
          </Field>
          <Field label="Its amount" required>
            <Input name="newAllowanceAmount" {...money} required />
          </Field>
        </>
      )}
      <div className="flex flex-wrap items-center justify-between gap-3 sm:col-span-2">
        <p aria-live="polite" className="text-sm">
          Total <Money value={total} />
        </p>
        {!adding && (
          <Button type="button" variant="ghost" size="sm" onClick={() => setAdding(true)}>
            <Plus aria-hidden="true" />
            Add allowance
          </Button>
        )}
      </div>
    </div>
  );
}
