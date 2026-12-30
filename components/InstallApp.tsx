"use client";

import { Download, EllipsisVertical, Share } from "lucide-react";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Sheet } from "@/components/ui/sheet";

/** Chrome's own offer to install, which the page may keep and show later. No other browser makes one. */
type InstallOffer = Event & { prompt: () => Promise<unknown> };

const STEPS = "grid list-decimal gap-2 pl-5 text-sm";
const ICON = "inline size-4 align-text-bottom";

/**
 * On a phone's browser, how to put Raiz on the home screen (ADR-065): the steps for an iPhone and for Android, and where
 * the browser can install it itself, the button that does. Not shown in the installed app, nor on a wider screen.
 */
export function InstallApp({ className = "" }: { className?: string }) {
  const [offer, setOffer] = useState<InstallOffer | null>(null);
  useEffect(() => {
    const keep = (e: Event) => {
      e.preventDefault(); // Chrome's own bar would stand over the page
      setOffer(e as InstallOffer);
    };
    window.addEventListener("beforeinstallprompt", keep);
    return () => window.removeEventListener("beforeinstallprompt", keep);
  }, []);
  return (
    <div className={`[--soft:var(--secondary)] md:hidden [@media(display-mode:standalone)]:hidden ${className}`}>
      <Button type="button" variant="secondary" popoverTarget="install-app" className="min-h-11 w-full">
        <Download aria-hidden="true" />
        Install the app
      </Button>
      <Sheet id="install-app" title="Install the app" close="Close install steps">
        <div className="grid gap-5 text-foreground">
          {offer && (
            <Button
              type="button"
              className="min-h-11"
              onClick={async () => {
                setOffer(null); // an offer can be shown once
                await offer.prompt();
              }}
            >
              Install now
            </Button>
          )}
          <section className="grid gap-2">
            <h2 className="font-semibold">iPhone</h2>
            <ol className={STEPS}>
              <li>Open this page in Safari.</li>
              <li>
                Tap Share <Share aria-hidden="true" className={ICON} />. If you do not see it, tap the three dots first.
              </li>
              <li>Tap Add to Home Screen. You may have to scroll down to it.</li>
              <li>Tap Add.</li>
            </ol>
          </section>
          <section className="grid gap-2">
            <h2 className="font-semibold">Android</h2>
            <ol className={STEPS}>
              <li>Open this page in Chrome.</li>
              <li>
                Tap the three dots <EllipsisVertical aria-hidden="true" className={ICON} /> at the top right.
              </li>
              <li>Tap Add to Home screen or Install app.</li>
              <li>Tap Install.</li>
            </ol>
          </section>
          <p className="text-sm text-muted-foreground">Then open Raiz from its icon on your home screen.</p>
        </div>
      </Sheet>
    </div>
  );
}
