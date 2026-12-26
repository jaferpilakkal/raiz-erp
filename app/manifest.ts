import type { MetadataRoute } from "next";

// The staff app's install card; the parents have their own (public/family.webmanifest, same icons). No service worker
// here: installing needs none, and nothing of the app is kept on the device.
export default function manifest(): MetadataRoute.Manifest {
  const icon = (size: number) => ({ src: `/brand/app-${size}.png`, sizes: `${size}x${size}`, type: "image/png" });
  return {
    id: "/",
    name: "Raiz ERP",
    short_name: "Raiz",
    start_url: "/",
    scope: "/",
    display: "standalone",
    background_color: "#361f53", // design-colours: allow (what Android shows round the icon while the app opens)
    theme_color: "#361f53", // design-colours: allow (brand-deep; a manifest takes no CSS variable)
    icons: [icon(192), icon(512), { ...icon(512), purpose: "maskable" }],
  };
}
