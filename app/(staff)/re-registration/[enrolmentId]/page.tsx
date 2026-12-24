import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { z } from "zod";
import { ReRegisterForm } from "@/components/ReRegisterForm";
import { InstitutionName } from "@/components/ui/institution-name";
import { MetaList } from "@/components/ui/meta-list";
import { Page } from "@/components/ui/page";
import { PageHeader } from "@/components/ui/page-header";
import { reRegisterForParentAction } from "@/lib/actions/reregistration";
import { requireUser } from "@/lib/auth";
import { authorize } from "@/lib/authz";
import { answerPage } from "@/lib/db/reregistration";
import { formatYear } from "@/lib/format";

export const metadata: Metadata = { title: "Re-registration | Raiz" };

/** The parent's page (Y4) for a parent who calls: the office answers, and says who said so (Y5). */
export default async function OfficeReRegisterPage({ params }: { params: Promise<{ enrolmentId: string }> }) {
  const user = await requireUser();
  const { enrolmentId } = await params;
  const page = z.uuid().safeParse(enrolmentId).success ? await answerPage(enrolmentId) : null;
  if (!page || !authorize(user, "rereg.manage", { institutionId: page.askedBy }).ok) notFound();
  const { familyId, askedBy, ...shown } = page;
  void [familyId, askedBy]; // neither goes to the browser
  return (
    <Page template="form" className="grid grid-cols-[minmax(0,1fr)] gap-5">
      <PageHeader
        title={page.name}
        breadcrumb={[{ label: "Re-registration", href: "/re-registration" }, { label: page.name }]}
        meta={
          <MetaList>
            {`${page.next}, ${formatYear(page.year.label)}`}
            <InstitutionName name={page.institution} />
          </MetaList>
        }
      />
      <ReRegisterForm
        page={shown}
        action={reRegisterForParentAction.bind(null, enrolmentId)}
        doneHref="/re-registration"
        office
      />
    </Page>
  );
}
