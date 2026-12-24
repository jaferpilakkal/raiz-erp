import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PARENT_LINK } from "@/components/family/parts";
import { ReRegisterForm } from "@/components/ReRegisterForm";
import { InstitutionName } from "@/components/ui/institution-name";
import { reRegisterAction } from "@/lib/actions/family";
import { requireFamily } from "@/lib/auth/family";
import { familyYear } from "@/lib/db/family/children";
import { answerPage } from "@/lib/db/reregistration";
import { firstName } from "@/lib/families/labels";
import { formatYear } from "@/lib/format";

export const metadata: Metadata = { title: "Next school year | Raiz" };

/** Y4: a parent re-registers one child. */
export default async function ReRegisterPage({ params }: { params: Promise<{ enrolmentId: string }> }) {
  const { enrolmentId } = await params;
  const family = await requireFamily();
  const year = await familyYear(family, enrolmentId);
  if (!year?.live) notFound();
  const page = await answerPage(enrolmentId);
  const heading = <h1 className="text-2xl font-semibold text-brand-deep">{firstName(year.name)}, next school year</h1>;
  if (!page?.open || !page.asked)
    return (
      <>
        {heading}
        <p>This answer can no longer be changed here. Please call the school.</p>
        <Link href="/family" className={`justify-self-start ${PARENT_LINK}`}>
          Back to Home
        </Link>
      </>
    );
  const { familyId, askedBy, ...shown } = page;
  void [familyId, askedBy]; // neither goes to the browser
  return (
    <>
      <header className="grid">
        {heading}
        <p className="text-sm text-muted-foreground">
          {page.next}, {formatYear(page.year.label)}
        </p>
        <p className="text-sm text-muted-foreground">
          <InstitutionName
            name={page.institution}
            tone={page.institution === year.institutionName ? year.tone : undefined}
          />
        </p>
      </header>
      <p>Please check what we have. Change only what is different.</p>
      <ReRegisterForm page={shown} action={reRegisterAction.bind(null, enrolmentId)} doneHref="/family" />
    </>
  );
}
