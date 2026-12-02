import { notFound } from "next/navigation";
import { z } from "zod";
import { CollectForm } from "@/components/CollectForm";
import { MetaList } from "@/components/ui/meta-list";
import { Page } from "@/components/ui/page";
import { PageHeader } from "@/components/ui/page-header";
import { requireUser } from "@/lib/auth";
import { authorize } from "@/lib/authz";
import { today } from "@/lib/db/applications";
import { owedFor } from "@/lib/db/collection";
import { MODE } from "@/lib/documents/receipt";

/** Fee collection › Collect fee (F3): 404 outside the user's scope or without `fee.collect` for the student's institution. */
export default async function CollectPage({ params }: { params: Promise<{ enrolmentId: string }> }) {
  const { enrolmentId } = await params;
  const user = await requireUser();
  const id = z.uuid().safeParse(enrolmentId);
  const now = today();
  const owed = id.success ? await owedFor(user, id.data, now) : null;
  if (!id.success || !owed || !authorize(user, "fee.collect", { institutionId: owed.institutionId }).ok) notFound();

  return (
    <Page template="form" className="grid gap-5">
      <PageHeader
        title="Collect fee"
        breadcrumb={[
          { label: "Fee accounts", href: "/fee-collection" },
          { label: owed.studentName, href: `/fee-collection/${id.data}` },
          { label: "Collect fee" },
        ]}
        meta={<MetaList>{owed.admissionNo}</MetaList>}
      />
      <CollectForm
        enrolmentId={id.data}
        studentName={owed.studentName}
        today={now}
        terms={owed.terms}
        balance={owed.balance}
        dueNow={owed.dueNow}
        modes={Object.entries(MODE)}
        mastersLink={authorize(user, "masters.manage").ok}
      />
    </Page>
  );
}
