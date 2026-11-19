"use client";

import { useActionState } from "react";
import { setPasswordAction } from "@/lib/actions/auth";
import { Button } from "@/components/ui/button";

export function SetPasswordForm() {
  const [state, action, pending] = useActionState(setPasswordAction, undefined);
  return (
    <form action={action} className="flex flex-col gap-4">
      <label className="flex flex-col gap-1.5 text-sm font-medium">
        New password (at least 12 characters)
        <input
          name="password"
          type="password"
          autoComplete="new-password"
          minLength={12}
          required
          className="w-full rounded-lg border px-3 py-2.5"
        />
      </label>
      <label className="flex flex-col gap-1.5 text-sm font-medium">
        The same password again
        <input
          name="confirm"
          type="password"
          autoComplete="new-password"
          required
          className="w-full rounded-lg border px-3 py-2.5"
        />
      </label>
      {state && !state.ok && (
        <p role="alert" className="rounded-lg bg-status-closed-soft px-3 py-2 text-sm text-status-closed">
          {state.error.message}
        </p>
      )}
      <Button size="lg" pending={pending}>
        Set password
      </Button>
    </form>
  );
}
