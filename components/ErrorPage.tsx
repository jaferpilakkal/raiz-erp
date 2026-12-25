"use client";

import Link from "next/link";
import { unstable_isUnrecognizedActionError } from "next/navigation";
import { useEffect, useRef } from "react";
import { useOnline } from "@/components/Connection";
import { Button, buttonVariants } from "@/components/ui/button";

const FRAME = "mx-auto grid w-full max-w-md content-center justify-items-start gap-3 p-8";

export type ErrorProps = { error: unknown; retry: () => void };

/**
 * What a page that failed shows, inside the nearest frame that still stands (app/…/error.tsx). Without a connection it
 * says so, and tries again by itself once the connection is back. `home` only where every visitor of the frame may go.
 *
 * A page left open over a release is its own case: its buttons carry the old build's ids, which the server refuses.
 * `retry` would keep that build, so only loading the page again helps, and the person is told nothing was saved.
 */
export function ErrorPage({ error, retry, home }: ErrorProps & { home?: { href: string; label: string } }) {
  const online = useOnline();
  const updated = unstable_isUnrecognizedActionError(error);
  const wasOffline = useRef(false);
  useEffect(() => {
    if (online && wasOffline.current) retry();
    wasOffline.current = !online;
  }, [online, retry]);
  // Next.js gives a server's error a code and no message; the same code stands in the server's log
  const code = error instanceof Error && "digest" in error ? String(error.digest) : undefined;

  if (updated)
    return (
      <div className={FRAME}>
        <h1 className="text-xl font-semibold">The system was updated</h1>
        <p className="text-sm text-muted-foreground">
          This page was open since before the update, so your last step was not saved. Load the page again, then repeat
          it.
        </p>
        <Button type="button" onClick={() => window.location.reload()}>
          Load the page again
        </Button>
      </div>
    );

  return (
    <div className={FRAME}>
      <h1 className="text-xl font-semibold">{online ? "Something went wrong" : "No internet connection"}</h1>
      <p className="text-sm text-muted-foreground">
        {online
          ? "This page could not be loaded. If you were saving or paying, check whether it went through before you do it again."
          : "Check your Wi-Fi or mobile data. The page tries again when the connection is back."}
      </p>
      {online && code && <p className="text-sm text-muted-foreground">If it happens again, report code {code}.</p>}
      <div className="flex flex-wrap gap-2">
        <Button type="button" onClick={() => retry()}>
          Try again
        </Button>
        {online && home && (
          <Link href={home.href} className={buttonVariants({ variant: "secondary" })}>
            {home.label}
          </Link>
        )}
      </div>
    </div>
  );
}
