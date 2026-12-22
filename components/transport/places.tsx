"use client";

import { useState } from "react";
import { DialogForm } from "@/components/books/DialogForm";
import { routeText } from "@/components/transport/route-text";
import { Alert } from "@/components/ui/alert";
import { Field } from "@/components/ui/field";
import { Input, Textarea } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { placeAction } from "@/lib/actions/bus-places";
import type { RouteChoice } from "@/lib/db/transport/places";

const option = (r: RouteChoice) => `${routeText(r)}, ${r.taken} of ${r.seats} seats`;
const isFull = (r: RouteChoice) => r.taken >= r.seats;

function Reason({ bus, name }: { bus: string; name: string }) {
  return (
    <>
      <Alert tone="warning">
        {bus} is full. You can still place {name} with a reason.
      </Alert>
      <Field label="Reason" required>
        <Textarea name="reason" rows={2} maxLength={500} required />
      </Field>
    </>
  );
}

/** The Place window's form (R2, R3): the route sets the bus, a full one asks why. */
export function PlaceForm({
  enrolmentId,
  firstName,
  areaName,
  choices,
  closeHref,
}: {
  enrolmentId: string;
  firstName: string;
  areaName: string;
  choices: RouteChoice[];
  closeHref: string;
}) {
  const [routeId, setRouteId] = useState(choices.length === 1 ? choices[0]!.id : "");
  const route = choices.find((r) => r.id === routeId);
  return (
    <DialogForm action={placeAction.bind(null, enrolmentId)} submit="Place" closeHref={closeHref}>
      <Field label="Route" required hint={`Only routes that cover ${areaName} are listed.`}>
        <Select name="routeId" value={routeId} onChange={(e) => setRouteId(e.target.value)} required>
          <option value="">Choose…</option>
          {choices.map((r) => (
            <option key={r.id} value={r.id}>
              {option(r)}
            </option>
          ))}
        </Select>
      </Field>
      {route && isFull(route) && <Reason bus={route.busNumber} name={firstName} />}
    </DialogForm>
  );
}

/** Behind the switch of R3's Transport: another route or off the bus, or another number on this one. */
export function PlaceFields({
  place,
  choices,
  firstName,
  seen,
}: {
  place: { routeId: string; busId: string; trip: number; name: string; busNumber: string; number: number; of: number };
  choices: RouteChoice[];
  firstName: string;
  seen: string;
}) {
  const [routeId, setRouteId] = useState(place.routeId);
  const route = choices.find((r) => r.id === routeId);
  const full =
    route && route.id !== place.routeId && !(route.busId === place.busId && route.trip === place.trip) && isFull(route);
  return (
    <>
      <input type="hidden" name="seen" value={seen} />
      <Field label="Route" required>
        <Select name="routeId" value={routeId} onChange={(e) => setRouteId(e.target.value)} required>
          <option value={place.routeId}>{routeText(place)}</option>
          {choices
            .filter((r) => r.id !== place.routeId)
            .map((r) => (
              <option key={r.id} value={r.id}>
                {option(r)}
              </option>
            ))}
          <option value="off">Off the bus</option>
        </Select>
      </Field>
      {routeId === place.routeId && (
        <Field label="Number in the pick-up order" hint={`1 to ${place.of}`}>
          <Input name="number" type="number" min={1} max={place.of} defaultValue={place.number} className="w-28" />
        </Field>
      )}
      {full && <Reason bus={route.busNumber} name={firstName} />}
      <p className="text-xs text-muted-foreground">None of these changes the fees.</p>
    </>
  );
}
