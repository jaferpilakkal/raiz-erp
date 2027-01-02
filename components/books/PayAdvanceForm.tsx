"use client";

import { useState } from "react";
import { DialogForm } from "@/components/books/DialogForm";
import { Journal } from "@/components/books/Journal";
import { DateField } from "@/components/ui/date-field";
import { DescriptionList } from "@/components/ui/description-list";
import { Field } from "@/components/ui/field";
import { Money } from "@/components/ui/money";
import { Select } from "@/components/ui/select";
import { payAdvanceAction } from "@/lib/actions/hr";
import { journalRows, type Option } from "@/lib/books/forms";

/** Pay out an advance HR added (A6). Before Accounts has started there is no account to choose: only the day counts. */
export function PayAdvanceForm({
  advance,
  accounts,
  today,
  closeHref,
}: {
  advance: { id: string; who: string; fils: number };
  accounts: Option[];
  today: string;
  closeHref: string;
}) {
  const [from, setFrom] = useState(accounts.length === 1 ? accounts[0].value : "");
  const account = accounts.find((a) => a.value === from);
  return (
    <DialogForm action={payAdvanceAction.bind(null, advance.id)} submit="Pay out" closeHref={closeHref}>
      <DescriptionList
        inline
        items={[
          { label: "Person", value: advance.who },
          { label: "Amount", value: <Money value={advance.fils} fils /> },
        ]}
      />
      {accounts.length > 0 && (
        <Field label="Paid from" required>
          <Select name="from" value={from} onChange={(e) => setFrom(e.target.value)} required>
            <option value="">Choose</option>
            {accounts.map((a) => (
              <option key={a.value} value={a.value}>
                {a.label}
              </option>
            ))}
          </Select>
        </Field>
      )}
      <Field label="Payment date" required>
        <DateField name="date" defaultValue={today} max={today} required />
      </Field>
      {account && (
        <Journal
          rows={journalRows({
            to: [{ name: `Owed by ${advance.who}`, fils: advance.fils }],
            from: [{ name: account.label, fils: advance.fils }],
          })}
        />
      )}
    </DialogForm>
  );
}
