/// <reference types="next/image-types/global" />
"use client";

import "leaflet/dist/leaflet.css";
import shadow from "leaflet/dist/images/marker-shadow.png";
import icon2x from "leaflet/dist/images/marker-icon-2x.png";
import icon from "leaflet/dist/images/marker-icon.png";
import type * as Leaflet from "leaflet";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";

export type Mark = { lat: number; lng: number; label: string };

/** Where the bundler put an imported picture: its types promise an object, the build hands over the address. */
const url = (file: unknown) => (typeof file === "string" ? file : (file as { src: string }).src);

/** Abu Dhabi, for a map that has no mark yet. */
const NO_MARKS: [number, number] = [24.45, 54.38];

/**
 * A map with marks, on OpenStreetMap's squares (stage 3, decision 12). Only squares are asked of them, never a name or a
 * pin, and the request says which site asks (their rule) but not which page. Leaflet needs the browser, so it is loaded
 * when the map is first shown. The map is made once: new marks are drawn on it.
 */
export function MapView({
  marks,
  height,
  label,
  named = false,
  keepView = false,
  onPick,
  middle,
}: {
  marks: Mark[];
  height: number;
  label: string;
  /** Writes each mark's label beside it. */
  named?: boolean;
  /** Frames the first marks only; later ones move without moving the map (the live map, a place being picked). */
  keepView?: boolean;
  /** A click on the map. */
  onPick?: (lat: number, lng: number) => void;
  /** A button under the map, with these words, that picks the map's middle: by keyboard the map only moves and zooms. */
  middle?: string;
}) {
  const box = useRef<HTMLDivElement>(null);
  const framed = useRef(false);
  const pick = useRef(onPick);
  const [drawn, setDrawn] = useState<{ L: typeof Leaflet; map: Leaflet.Map; layer: Leaflet.LayerGroup } | null>(null);
  const shown = JSON.stringify(marks);

  useEffect(() => {
    pick.current = onPick;
  }, [onPick]);

  useEffect(() => {
    let gone = false;
    let remove: (() => void) | undefined;
    void import("leaflet").then(({ default: L }) => {
      if (gone) return;
      const map = L.map(box.current!).setView(NO_MARKS, 10);
      map.attributionControl.setPrefix(false); // the squares' own credit is the one asked for
      L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
        maxZoom: 19,
        referrerPolicy: "origin",
        attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
      }).addTo(map);
      map.on("click", (e: Leaflet.LeafletMouseEvent) => {
        const at = e.latlng.wrap();
        pick.current?.(at.lat, at.lng);
      });
      framed.current = false;
      setDrawn({ L, map, layer: L.layerGroup().addTo(map) });
      remove = () => map.remove();
    });
    return () => {
      gone = true;
      setDrawn(null);
      remove?.();
    };
  }, []);

  useEffect(() => {
    if (!drawn) return;
    const { L, map, layer } = drawn;
    const all = JSON.parse(shown) as Mark[];
    // Leaflet's own guess at where its marker lies does not survive a bundler
    const pin = L.icon({
      iconUrl: url(icon),
      iconRetinaUrl: url(icon2x),
      shadowUrl: url(shadow),
      iconSize: [25, 41],
      iconAnchor: [12, 41],
      shadowSize: [41, 41],
    });
    layer.clearLayers();
    for (const m of all) {
      const marker = L.marker([m.lat, m.lng], { icon: pin, title: m.label, alt: m.label }).addTo(layer);
      if (!named) continue;
      const text = document.createElement("span"); // as text: a bus's number is what somebody typed
      text.textContent = m.label;
      marker.bindTooltip(text, { permanent: true, direction: "top", offset: [0, -36] });
    }
    if (!all.length || (keepView && framed.current)) return;
    // room for the labels, which stand above their marks
    const padding: [number, number] = named ? [60, 60] : [0, 0];
    map.fitBounds(L.latLngBounds(all.map((m) => [m.lat, m.lng])), { maxZoom: 16, padding });
    framed.current = true;
  }, [drawn, shown, named, keepView]);

  const map = (
    <div ref={box} role="region" aria-label={label} style={{ height }} className="isolate rounded-md border" />
  );
  if (!middle) return map;
  return (
    <div className="grid justify-items-start gap-2">
      <div className="w-full">{map}</div>
      <Button
        type="button"
        variant="secondary"
        size="lg"
        className="whitespace-normal" // the words are longer than a phone's window is wide
        onClick={() => {
          const at = drawn?.map.getCenter().wrap();
          if (at) pick.current?.(at.lat, at.lng);
        }}
      >
        {middle}
      </Button>
    </div>
  );
}
