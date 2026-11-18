import Link from "next/link";
import { ForgotPasswordForm } from "./form";

export default async function ForgotPasswordPage({ searchParams }: { searchParams: Promise<{ expired?: string }> }) {
  const { expired } = await searchParams;
  return (
    <main className="mx-auto flex min-h-screen max-w-sm flex-col justify-center gap-6 p-6">
      <h1 className="text-2xl font-semibold">Forgot password</h1>
      {expired && (
        <p role="alert" className="text-sm text-red-700">
          That link has expired or was already used. Ask for a new one below.
        </p>
      )}
      <ForgotPasswordForm />
      <Link href="/login" className="text-sm underline">
        Back to sign in
      </Link>
    </main>
  );
}
