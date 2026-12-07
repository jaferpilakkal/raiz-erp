import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { may } from "@/lib/authz";

/**
 * Masters are for a Super Admin (`masters.manage`) and, for the fee structure, receipt settings and class teachers of
 * their own institutions, an institution admin (`institution.settings`); anyone else gets a 404. Every page and every
 * masters action authorizes again on the server, each with its own permission.
 */
export default async function MastersLayout({ children }: { children: React.ReactNode }) {
  const user = await requireUser();
  if (!may(user, "masters.manage") && !may(user, "institution.settings")) notFound();
  return children;
}
