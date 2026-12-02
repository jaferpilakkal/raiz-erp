import { notFound } from "next/navigation";
import { z } from "zod";
import { Card } from "@/components/Card";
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
      <p className="text-sm text-muted-foreground">
        Type what the parent pays and how. It pays the oldest unpaid term first; anything more flows into the next term.
        Saving the payment creates the receipt.
      </p>
      <Card title={`Collect fee · ${owed.studentName} · ${owed.admissionNo}`} testId="collect">
        <CollectForm
          enrolmentId={id.data}
          today={now}
          terms={owed.terms}
          balance={owed.balance}
          dueNow={owed.dueNow}
          modes={Object.entries(MODE)}
        />
      </Card>
    </Page>
  );
}
