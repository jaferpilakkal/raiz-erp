import { AdmissionForm } from "@/components/AdmissionForm";
import { submitManualApplicationAction } from "@/lib/actions/applications";
import { requireUser } from "@/lib/auth";
import { institutionsFor } from "@/lib/authz";
import { admissionOptions } from "@/lib/db/admission-options";

export default async function ManualEntryPage() {
  const user = await requireUser();
  const options = await admissionOptions(institutionsFor(user));
  return (
    <section className="grid gap-4">
      <h1 className="text-xl font-semibold">Manual entry</h1>
      <p className="text-sm text-neutral-600">
        The office fills the same form for a family. It is recorded as a manual entry.
      </p>
      <AdmissionForm action={submitManualApplicationAction} options={options} submitLabel="Save form" />
    </section>
  );
}
