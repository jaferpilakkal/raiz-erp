import { Dialog } from "@/components/Dialog";
import { PinForm } from "@/components/transport/PinForm";
import { pinStamp, type TransportChild } from "@/lib/db/transport/child";

/** "Verify" (R3): the parent's pin on the map. The caller has checked that there is one, not verified. */
export function PinWindow({ child, closeHref }: { child: TransportChild; closeHref: string }) {
  return (
    <Dialog title={`Pick-up pin of ${child.name}`} closeHref={closeHref} closeButton={false}>
      <p className="mb-4 text-sm text-muted-foreground">
        {[child.areaName, child.pickupPoint].filter(Boolean).join(", ")}
      </p>
      <PinForm
        enrolmentId={child.id}
        seen={pinStamp(child)}
        lat={child.pinLat!}
        lng={child.pinLng!}
        closeHref={closeHref}
      />
    </Dialog>
  );
}
