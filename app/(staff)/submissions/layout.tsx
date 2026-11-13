import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { can } from "@/lib/authz";

/** Submissions belong to officers and the super admin; anyone else gets a 404 (the export route checks again). */
export default async function SubmissionsLayout({ children }: { children: React.ReactNode }) {
  if (!can[(await requireUser()).role].has("application.review")) notFound();
  return <div className="max-w-6xl">{children}</div>;
}
