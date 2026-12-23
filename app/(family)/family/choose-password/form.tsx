"use client";

import Link from "next/link";
import { useActionState } from "react";
import { Alert } from "@/components/ui/alert";
import { Button, buttonVariants } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { choosePasswordAction } from "@/lib/actions/family-auth";

export function ChoosePasswordForm({ token }: { token: string }) {
  const [state, action, pending] = useActionState(choosePasswordAction, undefined);
  return (
    <form action={action} className="flex flex-col gap-4">
      <input type="hidden" name="token" value={token} />
      <Field label="Password" required hint="At least 12 characters.">
        <Input
          name="password"
          type="password"
          autoComplete="new-password"
          minLength={12}
          required
          className="min-h-11"
        />
      </Field>
      <Field label="Password again" required>
        <Input name="confirm" type="password" autoComplete="new-password" required className="min-h-11" />
      </Field>
      {state && !state.ok && (
        <>
          <Alert tone="danger" refusal>
            {state.error.message}
          </Alert>
          <Link href="/family/forgot-password" className={buttonVariants({ variant: "link", className: "min-h-11" })}>
            Forgot password
          </Link>
        </>
      )}
      <Button size="lg" pending={pending}>
        Save and open Raiz
      </Button>
    </form>
  );
}
