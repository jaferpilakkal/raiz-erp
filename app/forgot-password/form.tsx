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
      <label className="flex flex-col gap-1 text-sm">
        Email
        <input name="email" type="email" autoComplete="username" required className="rounded border px-3 py-2" />
      </label>
      {state && !state.ok && (
        <p role="alert" className="text-sm text-red-700">
          {state.error.message}
        </p>
      )}
      <button disabled={pending} className="rounded bg-black px-3 py-2 text-white disabled:opacity-50">
        Send a link
      </button>
    </form>
  );
}
