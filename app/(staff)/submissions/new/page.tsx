import { notFound } from "next/navigation";
import { Page } from "@/components/ui/page";
import { PageHeader } from "@/components/ui/page-header";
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
    <Page template="form" className="grid gap-4">
      <PageHeader
        title="Manual entry"
        breadcrumb={[{ label: "Submissions", href: "/submissions" }, { label: "Manual entry" }]}
      />
      <p className="text-muted-foreground">
        The office fills the same form for a family. It is recorded as a manual entry.
      </p>
      <AdmissionForm action={submitManualApplicationAction} options={options} submitLabel="Save form" />
    </Page>
  );
}
