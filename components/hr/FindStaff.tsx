"use client";

import { Search } from "lucide-react";
import Link from "next/link";
import { useActionState } from "react";
import { LinkPending } from "@/components/LinkPending";
import { Alert } from "@/components/ui/alert";
import { Button, buttonVariants } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { findStaffAction, type FindResult } from "@/lib/actions/hr";
import type { Found } from "@/lib/db/hr/staff";
import { formatDate } from "@/lib/format";

/** Find the person first (H4): whether and where either institution employs or employed them, and what can be done. */
export function FindStaff({ one, today }: { one: { id: string; name: string }; today: string }) {
  const [state, find, pending] = useActionState(
    async (prev: FindResult | undefined, form: FormData) => findStaffAction(one.id, prev, form),
    undefined,
  );
  const add = `/hr/staff/new?institution=${one.id}`;
  return (
    <div className="grid gap-4">
      {/* what was typed stays in the box beside its answer; it never enters the address */}
      <form action={find} onReset={(e) => e.preventDefault()} className="flex flex-wrap items-end gap-3">
        <Field label="Emirates ID or name, searched in both institutions" className="w-full max-w-md">
          <Input name="q" type="search" maxLength={120} autoComplete="off" required />
        </Field>
        <Button variant="secondary" pending={pending}>
          <Search aria-hidden="true" />
          Find
        </Button>
      </form>
      <div aria-live="polite" className="grid gap-3" data-testid="found">
        {state?.ok === false && <Alert tone="danger">{state.error.message}</Alert>}
        {state?.ok && (
          <>
            {state.found.length ? (
              <ul className="grid divide-y divide-border border-y border-border">
                {state.found.map((p) => (
                  <li key={p.staffId} className="flex flex-wrap items-center justify-between gap-3 py-3">
                    <Person p={p} here={one.id} today={today} />
                    {p.institutionId === one.id ? (
                      <Link href={`/hr/staff/${p.employmentId}`} className={buttonVariants({ variant: "secondary" })}>
                        Open the profile
                        <LinkPending />
                      </Link>
                    ) : (
                      p.lastDay &&
                      p.lastDay < today && (
                        <Link href={`${add}&person=${p.staffId}`} className={buttonVariants({ variant: "secondary" })}>
                          Start an employment here
                          <LinkPending />
                        </Link>
                      )
                    )}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm">
                {state.byName
                  ? "No one by this name in either institution."
                  : "No one with this Emirates ID in either institution."}
              </p>
            )}
            {state.more && <p className="text-sm text-muted-foreground">There are more. Type more of the name.</p>}
            <div>
              <Link href={`${add}&new=1`} className={buttonVariants({ variant: "secondary" })}>
                Add a new person
                <LinkPending />
              </Link>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

function Person({ p, here, today }: { p: Found; here: string; today: string }) {
  const left = p.lastDay && `${p.lastDay < today ? "left" : "leaves"} ${p.institutionName} on ${formatDate(p.lastDay)}`;
  return (
    <div className="grid gap-1 text-sm">
      <span>
        <span className="font-semibold">{p.name}</span>
        {p.emiratesId && ` · ${p.emiratesId}`}
        {` · ${left || (p.joinedOn > today ? `starts at ${p.institutionName} on ${formatDate(p.joinedOn)}` : `employed by ${p.institutionName}`)}`}
      </span>
      {!p.lastDay && p.institutionId !== here && (
        <span className="text-muted-foreground">
          They cannot be added here. Their HR records “Moves to the other institution” on their profile, and they then
          show here to complete.
        </span>
      )}
      {p.lastDay && p.lastDay >= today && p.institutionId !== here && (
        <span className="text-muted-foreground">An employment here can be started once that day is over.</span>
      )}
      {p.lastDay && p.lastDay < today && p.institutionId === here && (
        <span className="text-muted-foreground">Make them active again on their profile.</span>
      )}
    </div>
  );
}
