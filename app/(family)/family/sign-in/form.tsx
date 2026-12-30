"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import { Alert } from "@/components/ui/alert";
import { Button, buttonVariants } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { familySignInAction } from "@/lib/actions/family-auth";

export function FamilySignInForm({ fees }: { fees: boolean }) {
  const [state, action, pending] = useActionState(familySignInAction, undefined);
  // React empties a form once its action has answered: a refused sign-in keeps the email that was typed
  const [email, setEmail] = useState("");
  return (
    <>
      <form
        action={action}
        onSubmit={(e) => setEmail(String(new FormData(e.currentTarget).get("email")))}
        className="flex flex-col gap-4"
      >
        {fees && <input type="hidden" name="to" value="fees" />}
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
      <div className="flex flex-col items-center">
        <Link href="/family/forgot-password" className={buttonVariants({ variant: "link", className: "min-h-11" })}>
          Forgot password
        </Link>
        <p className="text-sm text-muted-foreground">Raiz emails a link to choose a new one.</p>
      </div>
    </>
  );
}
