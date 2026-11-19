import Link from "next/link";
import { AuthShell } from "@/components/AuthShell";
import { ForgotPasswordForm } from "./form";

export default async function ForgotPasswordPage({ searchParams }: { searchParams: Promise<{ expired?: string }> }) {
  const { expired } = await searchParams;
  return (
    <AuthShell title="Forgot password">
      {expired && (
        <p role="alert" className="rounded-lg bg-status-closed-soft px-3 py-2 text-sm text-status-closed">
          That link has expired or was already used. Ask for a new one below.
        </p>
      )}
      <ForgotPasswordForm />
      <Link href="/login" className="text-sm font-medium text-primary underline underline-offset-4">
        Back to sign in
      </Link>
    </AuthShell>
  );
}
