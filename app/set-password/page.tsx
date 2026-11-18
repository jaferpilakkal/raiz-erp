import { requireUser } from "@/lib/auth";
import { SetPasswordForm } from "./form";

/** Where invite and reset links land (/auth/confirm): the staff member chooses their own password. */
export default async function SetPasswordPage() {
  const user = await requireUser();
  return (
    <main className="mx-auto flex min-h-screen max-w-sm flex-col justify-center gap-6 p-6">
      <h1 className="text-2xl font-semibold">Set your password</h1>
      <p className="text-sm text-neutral-600">{user.email}</p>
      <SetPasswordForm />
    </main>
  );
}
