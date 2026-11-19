import { AuthShell } from "@/components/AuthShell";
import { requireUser } from "@/lib/auth";
import { SetPasswordForm } from "./form";

/** Where invite and reset links land (/auth/confirm): the staff member chooses their own password. */
export default async function SetPasswordPage() {
  const user = await requireUser();
  return (
    <AuthShell title="Set your password">
      <p className="-mt-3 text-sm text-muted-foreground">{user.email}</p>
      <SetPasswordForm />
    </AuthShell>
  );
}
