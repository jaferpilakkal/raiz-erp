import { AuthShell } from "@/components/AuthShell";
import { Button } from "@/components/ui/button";
import { familySignOutAction } from "@/lib/actions/family-auth";
import { requireFamily } from "@/lib/auth/family";

/** Where a family lands until Home is built (stage 4, PR 4). */
export default async function FamilyPage() {
  const family = await requireFamily();
  return (
    <AuthShell title={family.name ?? family.email}>
      <p>Your children’s pages open here soon.</p>
      <form action={familySignOutAction} className="flex flex-col">
        <Button size="lg" variant="secondary">
          Sign out
        </Button>
      </form>
    </AuthShell>
  );
}
