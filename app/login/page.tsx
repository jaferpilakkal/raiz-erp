"use client";

import Link from "next/link";
import { useActionState } from "react";
import { loginAction } from "@/lib/actions/auth";

export default function LoginPage() {
  const [state, action, pending] = useActionState(loginAction, undefined);
  return (
    <main className="mx-auto flex min-h-screen max-w-sm flex-col justify-center gap-6 p-6">
      <h1 className="text-2xl font-semibold">RAIZ ERP</h1>
      <form action={action} className="flex flex-col gap-4">
        <label className="flex flex-col gap-1 text-sm">
          Email
          <input name="email" type="email" autoComplete="username" required className="rounded border px-3 py-2" />
        </label>
        <label className="flex flex-col gap-1 text-sm">
          Password
          <input
            name="password"
            type="password"
            autoComplete="current-password"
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
          Sign in
        </button>
      </form>
      <Link href="/forgot-password" className="text-sm underline">
        Forgot password?
      </Link>
    </main>
  );
}
