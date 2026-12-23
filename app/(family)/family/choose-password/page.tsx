import type { Metadata } from "next";
import Link from "next/link";
import { AuthShell } from "@/components/AuthShell";
import { Alert } from "@/components/ui/alert";
import { buttonVariants } from "@/components/ui/button";
import { openLink } from "@/lib/workflows/family/login";
import { ChoosePasswordForm } from "./form";

// the address holds the link's token: it goes to no other site and into no index
export const metadata: Metadata = { referrer: "no-referrer", robots: { index: false, follow: false } };

/** Where an invitation or a new-password link lands. Opening it uses nothing up. */
export default async function ChoosePasswordPage({ searchParams }: { searchParams: Promise<{ token?: string }> }) {
  const { token } = await searchParams;
  const link = typeof token === "string" ? await openLink(token) : null;
  return (
    <AuthShell title="Choose your password">
      {link ? (
        <>
          <p className="-mt-3 text-sm break-words text-muted-foreground">{link.email}</p>
          <ChoosePasswordForm token={token!} />
        </>
      ) : (
        <>
          <Alert tone="danger" refusal>
            That link has expired or was already used.
          </Alert>
          <Link href="/family/forgot-password" className={buttonVariants({ variant: "link", className: "min-h-11" })}>
            Forgot password
          </Link>
        </>
      )}
    </AuthShell>
  );
}
