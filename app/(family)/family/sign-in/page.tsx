import Link from "next/link";
import { redirect } from "next/navigation";
import { AuthShell } from "@/components/AuthShell";
import { InstallApp } from "@/components/InstallApp";
import { Alert } from "@/components/ui/alert";
import { buttonVariants } from "@/components/ui/button";
import { getFamily } from "@/lib/auth/family";
import { CLOSED_LOGIN } from "@/lib/families/labels";
import { FamilySignInForm } from "./form";

/** `?closed`: sent here by Choose password once the login has closed. `?to=fees`: the link of the 28th's reminder. */
export default async function FamilySignInPage({
  searchParams,
}: {
  searchParams: Promise<{ closed?: string; to?: string }>;
}) {
  const sp = await searchParams;
  const fees = sp.to === "fees";
  if (await getFamily()) redirect(fees ? "/family/fees" : "/family");
  const closed = sp.closed !== undefined;
  return (
    <AuthShell title="Parent sign in">
      {closed && (
        <Alert tone="danger" refusal>
          {CLOSED_LOGIN}
        </Alert>
      )}
      <FamilySignInForm fees={fees} />
      <Link href="/login" className={buttonVariants({ variant: "link", className: "min-h-11" })}>
        Are you staff? Sign in here
      </Link>
      <InstallApp />
    </AuthShell>
  );
}
