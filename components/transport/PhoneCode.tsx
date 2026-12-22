"use client";

import { useState } from "react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { DescriptionList } from "@/components/ui/description-list";
import { newPhoneCodeAction } from "@/lib/actions/transport";

/**
 * Behind the Trip times switch (R6): a new code for the bus's phone, with what to type into Traccar Client. It is held
 * only here, so it is gone once the section locks; it cannot be read again.
 */
export function PhoneCode({ busId, registered }: { busId: string; registered: boolean }) {
  const [made, setMade] = useState<{ server: string; code: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function make() {
    setPending(true);
    setError(null);
    const result = await newPhoneCodeAction(busId).catch(() => null);
    setPending(false);
    if (result?.ok && "code" in result) setMade({ server: `${location.origin}/api/bus-position`, code: result.code });
    else setError(result && !result.ok ? result.error.message : "Not made. Try again.");
  }

  return (
    <div className="grid justify-items-start gap-2">
      {error && (
        <Alert tone="danger" refusal>
          {error}
        </Alert>
      )}
      {made ? (
        <div role="status" className="grid gap-2">
          <p className="text-sm">Type these into Traccar Client. The code is shown only now.</p>
          <DescriptionList
            inline
            items={[
              { label: "Server URL", value: <span className="font-mono break-all select-all">{made.server}</span> },
              {
                label: "Device identifier",
                value: <span className="font-mono break-all select-all">{made.code}</span>,
              },
            ]}
          />
          {/* the app's own defaults send nothing while a bus stands still, which reads as "No signal" */}
          <p className="text-sm">
            In its settings: Accuracy highest, Distance 0, Interval 15, Stop detection off. Then switch tracking on.
          </p>
        </div>
      ) : (
        <>
          <Button type="button" variant="secondary" pending={pending} onClick={make}>
            New phone code
          </Button>
          {registered && <p className="text-xs text-muted-foreground">A new code ends the old one.</p>}
        </>
      )}
    </div>
  );
}
