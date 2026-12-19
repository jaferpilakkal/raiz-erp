import { notFound } from "next/navigation";
import { Page } from "@/components/ui/page";
import { PageHeader } from "@/components/ui/page-header";
import { AdmissionForm } from "@/components/AdmissionForm";
import { submitManualApplicationAction } from "@/lib/actions/applications";
import { requireUser } from "@/lib/auth";
import { institutionsFor, may } from "@/lib/authz";
import { admissionOptions } from "@/lib/db/admission-options";

export default async function ManualEntryPage() {
  const user = await requireUser();
  if (!may(user, "application.review")) notFound();
  const options = await admissionOptions({ institutionIds: institutionsFor(user, "application.review") });
  return (
    <Page template="form" className="grid gap-4">
      <PageHeader
        title="Manual entry"
        breadcrumb={[{ label: "Submissions", href: "/submissions" }, { label: "Manual entry" }]}
      />
      <AdmissionForm action={submitManualApplicationAction} options={options} submitLabel="Confirm and save" />
    </Page>
  );
}
