/// <reference types="next/image-types/global" />
"use client";

import "leaflet/dist/leaflet.css";
import shadow from "leaflet/dist/images/marker-shadow.png";
import icon2x from "leaflet/dist/images/marker-icon-2x.png";
import icon from "leaflet/dist/images/marker-icon.png";
import { useEffect, useRef } from "react";

export type Mark = { lat: number; lng: number; label: string };

/** Where the bundler put an imported picture: its types promise an object, the build hands over the address. */
const url = (file: unknown) => (typeof file === "string" ? file : (file as { src: string }).src);

/**
 * A map with marks, on OpenStreetMap's squares (stage 3, decision 12). Only squares are asked of them, never a name or a
 * pin, and the request says which site asks (their rule) but not which page. Leaflet needs the browser, so it is loaded
 * when the map is first shown.
 */
export function MapView({ marks, height, label }: { marks: Mark[]; height: number; label: string }) {
  const box = useRef<HTMLDivElement>(null);
  const shown = JSON.stringify(marks);

  useEffect(() => {
    let gone = false;
    let remove: (() => void) | undefined;
    void import("leaflet").then(({ default: L }) => {
      if (gone) return;
      const all = JSON.parse(shown) as Mark[];
      const map = L.map(box.current!);
      map.attributionControl.setPrefix(false); // the squares' own credit is the one asked for
      L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
        maxZoom: 19,
        referrerPolicy: "origin",
        attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
      }).addTo(map);
      // Leaflet's own guess at where its marker lies does not survive a bundler
      const pin = L.icon({
        iconUrl: url(icon),
        iconRetinaUrl: url(icon2x),
        shadowUrl: url(shadow),
        iconSize: [25, 41],
        iconAnchor: [12, 41],
        shadowSize: [41, 41],
      });
      for (const m of all) L.marker([m.lat, m.lng], { icon: pin, title: m.label, alt: m.label }).addTo(map);
      map.fitBounds(L.latLngBounds(all.map((m) => [m.lat, m.lng])), { maxZoom: 16 });
      remove = () => map.remove();
    });
    return () => {
      gone = true;
      remove?.();
    };
  }, [shown]);

  return <div ref={box} role="region" aria-label={label} style={{ height }} className="isolate rounded-md border" />;
}
