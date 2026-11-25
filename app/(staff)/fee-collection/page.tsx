import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { can } from "@/lib/authz";

/** Fee collection › Students (F1). M10 lays the ground; the list, its search and filters come in M11. */
export default async function FeeCollectionPage() {
  if (!can[(await requireUser()).role].has("fee.read")) notFound();
  return (
    <section className="grid gap-4">
      <div>
        <p className="text-sm font-medium text-muted-foreground">Fee collection</p>
        <h1 className="text-2xl font-semibold sm:text-[1.625rem]">Students</h1>
      </div>
      <div className="rounded-xl border bg-card p-5 text-sm text-muted-foreground">No students to show yet.</div>
    </section>
  );
}
