import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { z } from "zod";
import { PickerForm } from "@/components/PickerForm";
import { ReRegisterForm } from "@/components/ReRegisterForm";
import { Field } from "@/components/ui/field";
import { InstitutionName } from "@/components/ui/institution-name";
import { MetaList } from "@/components/ui/meta-list";
import { Page } from "@/components/ui/page";
import { PageHeader } from "@/components/ui/page-header";
import { Select } from "@/components/ui/select";
import { reRegisterForParentAction } from "@/lib/actions/reregistration";
import { requireUser } from "@/lib/auth";
import { authorize, may } from "@/lib/authz";
import { today } from "@/lib/db/applications";
import { answerPage, canComeBack, comebacks, officeChild } from "@/lib/db/reregistration";
import { enrolmentScope } from "@/lib/db/students";
import { formatGrade, formatYear } from "@/lib/format";
import { wayBack } from "@/lib/way-back";

export const metadata: Metadata = { title: "Re-registration | Raiz" };

/**
 * The parent's page (Y4) for a parent who calls: the office answers, and says who said so (Y5). Also for a child who
 * waits after the year's end (Y9), and for one who left and comes back, to the grade and year chosen here (Y10).
 */
export default async function OfficeReRegisterPage({
  params,
  searchParams,
}: {
  params: Promise<{ enrolmentId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const user = await requireUser();
  const { enrolmentId } = await params;
  const scope = z.uuid().safeParse(enrolmentId).success ? await enrolmentScope(enrolmentId) : null;
  if (!scope || !authorize(user, "rereg.manage", { institutionId: scope.institutionId }).ok) notFound();
  const [child, left, sp] = await Promise.all([officeChild(enrolmentId), canComeBack(enrolmentId), searchParams]);
  const goals = left ? await comebacks(today()) : [];
  const picked = typeof sp.to === "string" ? sp.to : child?.sent;
  const to = goals.find((g) => g.key === picked)?.key;
  const page = !left || to ? await answerPage(enrolmentId, today(), to) : null;
  if (
    !child ||
    (!page && (!left || to)) ||
    (page && !authorize(user, "rereg.manage", { institutionId: page.askedBy }).ok)
  )
    notFound();

  const from = wayBack(sp.from)?.href; // where the student's record was opened from: its way back is kept
  const back = left
    ? { label: "Students", href: `/students?${new URLSearchParams({ open: enrolmentId, ...(from && { from }) })}` }
    : child.waits && may(user, "yearend.decide")
      ? { label: "Year end", href: `/students/year-end?${new URLSearchParams({ institution: scope.institutionId })}` }
      : { label: "Re-registration", href: "/re-registration" };
  const header = (
    <PageHeader
      title={child.name}
      breadcrumb={[back, { label: child.name }]}
      meta={
        page && (
          <MetaList>
            {`${page.next}, ${formatYear(page.year.label)}`}
            <InstitutionName name={page.institution} />
          </MetaList>
        )
      }
    />
  );
  const picker = left && (
    <PickerForm>
      {from && <input type="hidden" name="from" value={from} />}
      <Field label="Grade and year">
        <Select name="to" defaultValue={to ?? ""}>
          <option value="">Choose…</option>
          {goals.map((g) => (
            <option key={g.key} value={g.key}>
              {`${formatGrade(g.grade)}, ${formatYear(g.year.label)}, ${g.institution}`}
            </option>
          ))}
        </Select>
      </Field>
    </PickerForm>
  );
  let form = <p className="text-sm">Choose the grade and year to re-register them in.</p>;
  if (page) {
    const { familyId, askedBy, ...shown } = page;
    void [familyId, askedBy]; // neither goes to the browser
    form = (
      <ReRegisterForm
        key={to}
        page={shown}
        to={to}
        action={reRegisterForParentAction.bind(null, enrolmentId)}
        doneHref={back.href}
        office
      />
    );
  }
  return (
    <Page template="form" className="grid grid-cols-[minmax(0,1fr)] gap-5">
      {header}
      {picker}
      {form}
    </Page>
  );
}
