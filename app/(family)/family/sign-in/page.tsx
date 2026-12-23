import { redirect } from "next/navigation";
import { AuthShell } from "@/components/AuthShell";
import { getFamily } from "@/lib/auth/family";
import { FamilySignInForm } from "./form";

export default async function FamilySignInPage() {
  if (await getFamily()) redirect("/family");
  return (
    <AuthShell title="Sign in">
      <FamilySignInForm />
    </AuthShell>
  );
}
