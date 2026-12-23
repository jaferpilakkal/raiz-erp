import type { ReactNode } from "react";
import { FamilyFrame } from "@/components/family/FamilyFrame";
import { requireFamily } from "@/lib/auth/family";

export default async function FamilyHomeLayout({ children }: { children: ReactNode }) {
  return <FamilyFrame family={await requireFamily()}>{children}</FamilyFrame>;
}
