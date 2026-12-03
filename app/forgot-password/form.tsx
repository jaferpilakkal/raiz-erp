"use client";

import { useActionState } from "react";
import { forgotPasswordAction } from "@/lib/actions/auth";
import { Alert } from "@/components/ui/alert";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";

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
      <Field label="Email" required>
        <Input name="email" type="email" autoComplete="username" required className="min-h-11" />
      </Field>
      {state && !state.ok && (
        <Alert tone="danger" refusal>
          {state.error.message}
        </Alert>
      )}
      <Button size="lg" pending={pending}>
        Send a link
      </Button>
    </form>
  );
}
