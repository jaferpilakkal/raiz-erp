"use client";

import { useActionState } from "react";
import { setPasswordAction } from "@/lib/actions/auth";
import { Alert } from "@/components/ui/alert";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";

export function SetPasswordForm() {
  const [state, action, pending] = useActionState(setPasswordAction, undefined);
  return (
    <form action={action} className="flex flex-col gap-4">
      <Field label="New password" required hint="Use at least 12 characters.">
        <Input
          name="password"
          type="password"
          autoComplete="new-password"
          minLength={12}
          required
          className="min-h-11"
        />
      </Field>
      <Field label="Confirm password" required>
        <Input name="confirm" type="password" autoComplete="new-password" required className="min-h-11" />
      </Field>
      {state && !state.ok && (
        <Alert tone="danger" refusal>
          {state.error.message}
        </Alert>
      )}
      <Button size="lg" pending={pending}>
        Set password
      </Button>
    </form>
  );
}
