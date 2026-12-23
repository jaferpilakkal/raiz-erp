import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";

// A parent's "not found", inside the parent's frame: the app's own leads to the staff's sign-in.
export default function FamilyNotFound() {
  return (
    <div className="grid justify-items-start gap-3">
      <h1 className="text-xl font-semibold">Page not found</h1>
      <p className="text-sm text-muted-foreground">This address does not lead to a page.</p>
      <Link href="/family" className={buttonVariants({ variant: "secondary", size: "lg" })}>
        Go to Home
      </Link>
    </div>
  );
}
