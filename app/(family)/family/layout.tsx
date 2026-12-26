import type { Metadata } from "next";

// a parent who installs from any of their pages gets an app that opens on /family, not on the staff sign-in
export const metadata: Metadata = { manifest: "/family.webmanifest" };

export default function FamilyInstall({ children }: { children: React.ReactNode }) {
  return children;
}
