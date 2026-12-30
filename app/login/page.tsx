"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import { AuthShell } from "@/components/AuthShell";
import { loginAction } from "@/lib/actions/auth";
import { InstallApp } from "@/components/InstallApp";
import { Alert } from "@/components/ui/alert";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Button, buttonVariants } from "@/components/ui/button";

export default function LoginPage() {
  const [state, action, pending] = useActionState(loginAction, undefined);
  // React empties a form once its action has answered: a refused sign-in keeps the email that was typed
  const [email, setEmail] = useState("");
  return (
    <AuthShell title="Staff sign in">
      <form
        action={action}
        onSubmit={(e) => setEmail(String(new FormData(e.currentTarget).get("email")))}
        className="flex flex-col gap-4"
      >
        <Field label="Email" required>
          <Input name="email" type="email" autoComplete="username" defaultValue={email} required className="min-h-11" />
        </Field>
        <Field label="Password" required>
          <Input name="password" type="password" autoComplete="current-password" required className="min-h-11" />
        </Field>
        {state && !state.ok && (
          <Alert tone="danger" refusal>
            {state.error.message}
          </Alert>
        )}
        <Button size="lg" pending={pending}>
          Sign in
        </Button>
      </form>
      <Link href="/forgot-password" className={buttonVariants({ variant: "link", className: "min-h-11" })}>
        Forgot password?
      </Link>
      <Link href="/family/sign-in" className={buttonVariants({ variant: "link", className: "min-h-11" })}>
        Are you a parent? Sign in here
      </Link>
      <InstallApp />
    </AuthShell>
  );
}
