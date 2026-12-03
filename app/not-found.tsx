import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";

// Shown for an unknown address and for a page's notFound(), inside the nearest layout (the staff shell when signed in),
// instead of Next.js's own black page.
export default function NotFound() {
  return (
    <div className="mx-auto grid w-full max-w-md content-center justify-items-start gap-3 p-8">
      <h1 className="text-xl font-semibold">Page not found</h1>
      <p className="text-sm text-muted-foreground">This address does not lead to a page. Check it, or start again.</p>
      <Link href="/" className={buttonVariants({ variant: "secondary" })}>
        Go to the start
      </Link>
    </div>
  );
}
