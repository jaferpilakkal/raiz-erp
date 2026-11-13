import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { authorize } from "@/lib/authz";

/** Masters are super admin only; anyone else gets a 404, and every masters action authorizes again on the server. */
export default async function MastersLayout({ children }: { children: React.ReactNode }) {
  if (!authorize(await requireUser(), "masters.manage").ok) notFound();
  return <div className="max-w-6xl">{children}</div>;
}
