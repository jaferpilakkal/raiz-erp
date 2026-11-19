"use client";

import { useActionState } from "react";
import { setPasswordAction } from "@/lib/actions/auth";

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
          className="w-full rounded-lg border px-3 py-2"
        />
      </label>
      <label className="flex flex-col gap-1.5 text-sm font-medium">
        The same password again
        <input
          name="confirm"
          type="password"
          autoComplete="new-password"
          required
          className="w-full rounded-lg border px-3 py-2"
        />
      </label>
      {state && !state.ok && (
        <p role="alert" className="rounded-lg bg-status-closed-soft px-3 py-2 text-sm text-status-closed">
          {state.error.message}
        </p>
      )}
      <button
        disabled={pending}
        className="rounded-lg bg-primary px-3 py-2.5 font-medium text-white hover:bg-primary/90 disabled:opacity-50"
      >
        Set password
      </button>
    </form>
  );
}
