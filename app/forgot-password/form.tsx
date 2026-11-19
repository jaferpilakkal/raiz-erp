"use client";

import { useActionState } from "react";
import { forgotPasswordAction } from "@/lib/actions/auth";

export function ForgotPasswordForm() {
  const [state, action, pending] = useActionState(forgotPasswordAction, undefined);
  if (state?.ok)
    return (
      <p role="status" className="text-sm">
        {state.message}
      </p>
    );
  return (
    <form action={action} className="flex flex-col gap-4">
      <label className="flex flex-col gap-1.5 text-sm font-medium">
        Email
        <input
          name="email"
          type="email"
          autoComplete="username"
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
        Send a link
      </button>
    </form>
  );
}
