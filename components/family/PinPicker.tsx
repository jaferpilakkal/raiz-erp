"use client";

import { useState } from "react";
import { DialogForm } from "@/components/books/DialogForm";
import { MapView, type Mark } from "@/components/transport/Map";
import { placePinAction } from "@/lib/actions/family";

/** "Move the pin" (P7): a click on the map places it; the coordinator verifies it. */
export function PinPicker({
  enrolmentId,
  pin,
  school,
  closeHref,
}: {
  enrolmentId: string;
  pin: { lat: number; lng: number } | null;
  school: Mark | null;
  closeHref: string;
}) {
  const [at, setAt] = useState(pin);
  return (
    <DialogForm action={placePinAction.bind(null, enrolmentId)} submit="Save pin" closeHref={closeHref}>
      <input type="hidden" name="lat" value={at?.lat ?? ""} />
      <input type="hidden" name="lng" value={at?.lng ?? ""} />
      <p className="text-sm text-muted-foreground">
        Click the map where the bus should stop, or move it with the arrow keys and use the button under it.
      </p>
      <MapView
        label="Map with the pick-up pin"
        height={320}
        named
        keepView
        // the pin first: the map opens on it
        marks={[...(at ? [{ ...at, label: "Pick-up pin" }] : []), ...(school ? [school] : [])]}
        onPick={(lat, lng) => setAt({ lat: Number(lat.toFixed(6)), lng: Number(lng.toFixed(6)) })}
        middle="Place the pin at the centre of the map"
      />
      <p role="status" className="text-xs text-muted-foreground">
        {at ? "The pin is placed." : "No pin yet."}
      </p>
    </DialogForm>
  );
}
