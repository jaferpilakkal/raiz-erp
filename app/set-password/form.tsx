"use client";

import { useActionState } from "react";
import { setPasswordAction } from "@/lib/actions/auth";

export function SetPasswordForm() {
  const [state, action, pending] = useActionState(setPasswordAction, undefined);
  return (
    <form action={action} className="flex flex-col gap-4">
      <label className="flex flex-col gap-1 text-sm">
        New password (at least 12 characters)
        <input
          name="password"
          type="password"
          autoComplete="new-password"
          minLength={12}
          required
          className="rounded border px-3 py-2"
        />
      </label>
      <label className="flex flex-col gap-1 text-sm">
        The same password again
        <input
          name="confirm"
          type="password"
          autoComplete="new-password"
          required
          className="rounded border px-3 py-2"
        />
      </label>
      {state && !state.ok && (
        <p role="alert" className="text-sm text-red-700">
          {state.error.message}
        </p>
      )}
      <button disabled={pending} className="rounded bg-black px-3 py-2 text-white disabled:opacity-50">
        Set password
      </button>
    </form>
  );
}
