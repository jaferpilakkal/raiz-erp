import Link from "next/link";
import { Alert } from "@/components/ui/alert";
import { AuthShell } from "@/components/AuthShell";
import { ForgotPasswordForm } from "./form";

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
      <Link href="/login" className="text-sm font-medium text-primary underline underline-offset-4">
        Back to sign in
      </Link>
    </AuthShell>
  );
}
