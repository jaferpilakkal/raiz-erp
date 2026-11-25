import { notFound } from "next/navigation";
import { AdmissionForm } from "@/components/AdmissionForm";
import { submitManualApplicationAction } from "@/lib/actions/applications";
import { requireUser } from "@/lib/auth";
import { can, institutionsFor } from "@/lib/authz";
import { admissionOptions } from "@/lib/db/admission-options";

export default async function ManualEntryPage() {
  const user = await requireUser();
  if (!can[user.role].has("application.review")) notFound();
  const options = await admissionOptions(institutionsFor(user));
  return (
    <section className="grid max-w-4xl gap-4">
      <div>
        <h1 className="text-2xl font-semibold sm:text-[1.625rem]">Manual entry</h1>
        <p className="text-muted-foreground">
          The office fills the same form for a family. It is recorded as a manual entry.
        </p>
      </div>
      <AdmissionForm action={submitManualApplicationAction} options={options} submitLabel="Save form" />
    </section>
  );
}
