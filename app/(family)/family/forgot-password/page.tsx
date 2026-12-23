import Link from "next/link";
import { AuthShell } from "@/components/AuthShell";
import { buttonVariants } from "@/components/ui/button";
import { FamilyForgotPasswordForm } from "./form";

export default function FamilyForgotPasswordPage() {
  return (
    <AuthShell title="Forgot password">
      <FamilyForgotPasswordForm />
      <Link href="/family/sign-in" className={buttonVariants({ variant: "link", className: "min-h-11" })}>
        Back to sign in
      </Link>
    </AuthShell>
  );
}
