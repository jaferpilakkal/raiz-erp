"use client";

import { unstable_isUnrecognizedActionError } from "next/navigation";
import { Button } from "@/components/ui/button";

// Shown instead of Next.js's own page when a page breaks. After a release a page opened before it no longer works: its
// buttons carry the old build's ids, and the server refuses them (seen live on 26 Dec 2026). Nothing was saved then, so
// it says so and leaves the reload to the person, who would otherwise take the last step for done.
export default function ErrorPage({ error }: { error: unknown }) {
  const updated = unstable_isUnrecognizedActionError(error);
  return (
    <div role="alert" className="mx-auto grid w-full max-w-md content-center justify-items-start gap-3 p-8">
      <h1 className="text-xl font-semibold">{updated ? "The system was updated" : "This page could not be shown"}</h1>
      <p className="text-sm text-muted-foreground">
        {updated
          ? "This page was open since before the update, so your last step was not saved. Load the page again, then repeat it."
          : "Load the page again. If it still does not open, tell the office what you were doing."}
      </p>
      <Button type="button" variant="secondary" onClick={() => window.location.reload()}>
        Load the page again
      </Button>
    </div>
  );
}
