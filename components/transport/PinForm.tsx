"use client";

import { DialogForm } from "@/components/books/DialogForm";
import { MapView } from "@/components/transport/Map";
import { verifyPinAction } from "@/lib/actions/bus-places";

/** The map and its one button. The coordinates stand under it: they are there when the map's squares are not. */
export function PinForm({
  enrolmentId,
  seen,
  lat,
  lng,
  closeHref,
}: {
  enrolmentId: string;
  seen: string;
  lat: number;
  lng: number;
  closeHref: string;
}) {
  return (
    <DialogForm action={verifyPinAction.bind(null, enrolmentId)} submit="Verify" closeHref={closeHref}>
      <input type="hidden" name="seen" value={seen} />
      <MapView label="Map with the pick-up pin" height={260} marks={[{ lat, lng, label: "Pick-up pin" }]} />
      <p className="text-xs text-muted-foreground tabular-nums">
        Pin at {lat.toFixed(6)}, {lng.toFixed(6)}
      </p>
    </DialogForm>
  );
}
