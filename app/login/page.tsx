"use client";

import Link from "next/link";
import { useActionState } from "react";
import { AuthShell } from "@/components/AuthShell";
import { loginAction } from "@/lib/actions/auth";
import { Button } from "@/components/ui/button";

export default function LoginPage() {
  const [state, action, pending] = useActionState(loginAction, undefined);
  return (
    <AuthShell title="Sign in">
      <form action={action} className="flex flex-col gap-4">
        <label className="flex flex-col gap-1.5 text-sm font-medium">
          Email
          <input
            name="email"
            type="email"
            autoComplete="username"
            required
            className="w-full rounded-lg border px-3 py-2.5"
          />
        </label>
        <label className="flex flex-col gap-1.5 text-sm font-medium">
          Password
          <input
            name="password"
            type="password"
            autoComplete="current-password"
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
          Sign in
        </Button>
      </form>
      <Link href="/forgot-password" className="text-sm font-medium text-primary underline underline-offset-4">
        Forgot password?
      </Link>
    </AuthShell>
  );
}
