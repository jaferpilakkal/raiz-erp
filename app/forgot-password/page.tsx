import Link from "next/link";
import { Alert } from "@/components/ui/alert";
import { AuthShell } from "@/components/AuthShell";
import { ForgotPasswordForm } from "./form";
import { buttonVariants } from "@/components/ui/button";

export default async function ForgotPasswordPage({ searchParams }: { searchParams: Promise<{ expired?: string }> }) {
  const { expired } = await searchParams;
  return (
    <AuthShell title="Forgot password">
      {expired && (
        <Alert tone="danger" refusal>
          That link has expired or was already used. Ask for a new one below.
        </Alert>
      )}
      <ForgotPasswordForm />
      <Link href="/login" className={buttonVariants({ variant: "link" })}>
        Back to sign in
      </Link>
    </AuthShell>
  );
}
