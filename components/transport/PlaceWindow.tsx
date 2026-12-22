import Link from "next/link";
import { Dialog } from "@/components/Dialog";
import { PlaceForm } from "@/components/transport/places";
import type { TransportChild } from "@/lib/db/transport/child";
import { choicesFor } from "@/lib/db/transport/student";

/** "Place <name>" (R2, R3). The caller has checked that the child has no place and is billed. */
export async function PlaceWindow({ child, closeHref }: { child: TransportChild; closeHref: string }) {
  const choices = await choicesFor(child);
  return (
    <Dialog title={`Place ${child.name}`} closeHref={closeHref} closeButton={!choices.length}>
      <p className="mb-4 text-sm text-muted-foreground">
        {[child.areaName, child.pickupPoint].filter(Boolean).join(", ")}
      </p>
      {choices.length ? (
        <PlaceForm
          enrolmentId={child.id}
          firstName={child.name.split(" ")[0]!}
          areaName={child.areaName!}
          choices={choices}
          closeHref={closeHref}
        />
      ) : (
        <p className="text-sm">
          No route covers {child.areaName ?? "this area"} yet. Add the area to a route in{" "}
          <Link
            href={`/transport/routes?institution=${child.institutionId}`}
            className="text-primary underline underline-offset-4 hover:no-underline"
          >
            Routes
          </Link>
          .
        </p>
      )}
    </Dialog>
  );
}
