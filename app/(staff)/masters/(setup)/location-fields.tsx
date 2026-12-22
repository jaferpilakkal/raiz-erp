"use client";

import { useState } from "react";
import { MapView } from "@/components/transport/Map";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";

/** "Map location" behind the institution's switch (Q38): typed, or placed by a click on the map; the live map's mark. */
export function LocationFields({ lat, lng }: { lat: number | null; lng: number | null }) {
  const [at, setAt] = useState({ lat: String(lat ?? ""), lng: String(lng ?? "") });
  const here = { lat: Number(at.lat), lng: Number(at.lng), label: "School" };
  const placed = at.lat.trim() !== "" && at.lng.trim() !== "" && Math.abs(here.lat) <= 90 && Math.abs(here.lng) <= 180;
  return (
    <fieldset className="col-span-full grid grid-cols-2 gap-4">
      <legend className="mb-1 text-sm font-semibold">Map location</legend>
      <Field label="Latitude">
        <Input
          name="mapLat"
          inputMode="decimal"
          value={at.lat}
          onChange={(e) => setAt({ ...at, lat: e.target.value })}
        />
      </Field>
      <Field label="Longitude">
        <Input
          name="mapLng"
          inputMode="decimal"
          value={at.lng}
          onChange={(e) => setAt({ ...at, lng: e.target.value })}
        />
      </Field>
      <div className="col-span-full grid gap-1">
        <MapView
          label="Map with the school's location"
          height={240}
          marks={placed ? [here] : []}
          keepView
          onPick={(y, x) => setAt({ lat: y.toFixed(6), lng: x.toFixed(6) })}
        />
        <p className="text-xs text-muted-foreground">
          Click the map to place the school. Clear both fields for no mark.
        </p>
      </div>
    </fieldset>
  );
}
