import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { ActionForm } from "@/components/ActionForm";
import { DialogForm } from "@/components/books/DialogForm";
import { Seen } from "@/components/books/Seen";
import { Dialog } from "@/components/Dialog";
import { MarkFields, Raise } from "@/components/hr/AppraisalFields";
import { NewSalary } from "@/components/hr/NewSalary";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { DescriptionList } from "@/components/ui/description-list";
import { Field } from "@/components/ui/field";
import { Textarea } from "@/components/ui/input";
import { InstitutionName } from "@/components/ui/institution-name";
import { MetaList } from "@/components/ui/meta-list";
import { Money } from "@/components/ui/money";
import { Page } from "@/components/ui/page";
import { PageHeader } from "@/components/ui/page-header";
import { Section } from "@/components/ui/section";
import { fillAppraisalAction, finishAppraisalAction, sendBackAppraisalAction } from "@/lib/actions/hr";
import { requireUser } from "@/lib/auth";
import { authorize } from "@/lib/authz";
import { today } from "@/lib/db/applications";
import { appraisalOf, pointsOf } from "@/lib/db/hr/appraisals";
import { staffRecord } from "@/lib/db/hr/staff";
import { formatDate } from "@/lib/format";
import { APPRAISAL_STATE, average, fillerOf, fills, periodText } from "@/lib/hr/appraisal";
import { finishStamp } from "@/lib/workflows/hr/appraisals";

/** One appraisal (H10): filled in by whoever the person's roles name, checked and finished by HR, then as its PDF. */
export default async function AppraisalPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ dialog?: string | string[] }>;
}) {
  const [{ id }, { dialog }] = await Promise.all([params, searchParams]);
  const user = await requireUser();
  const a = z.uuid().safeParse(id).success ? await appraisalOf(id) : null;
  if (!a || !(authorize(user, "hr.read", a).ok || fills(user, a))) notFound();
  const r = await staffRecord(a.employmentId);
  if (!r) notFound();

  const here = `/hr/appraisals/${id}`;
  const finishes = a.state === "to_finish" && authorize(user, "hr.manage", a).ok && a.userId !== user.id;
  const filling = a.state === "to_fill" && fills(user, a);
  const points = filling ? await pointsOf(a.institutionId, a.held) : [];
  const now = r.salaries.find((s) => s.month <= today().slice(0, 7)) ?? r.salaries[0];

  return (
    <Page template="record" className="grid gap-5">
      <PageHeader
        title={`Appraisal of ${a.name}`}
        person={a.name}
        dock
        breadcrumb={[{ label: "Appraisals", href: `/hr/appraisals?institution=${a.institutionId}` }, { label: a.name }]}
        status={<Badge role={APPRAISAL_STATE[a.state].role}>{APPRAISAL_STATE[a.state].label}</Badge>}
        meta={
          <MetaList>
            <InstitutionName name={r.institutionName} />
            {a.jobTitle}
            {periodText(a.from, a.to)}
          </MetaList>
        }
        actions={
          <div className="flex flex-wrap gap-2 max-md:contents">
            {finishes && (
              <>
                <Link
                  href={`${here}?dialog=back`}
                  scroll={false}
                  prefetch={false}
                  className={buttonVariants({ variant: "secondary" })}
                >
                  {`Send back to ${a.filledBy ?? "whoever filled it in"}`}
                </Link>
                <Link href={`${here}?dialog=finish`} scroll={false} prefetch={false} className={buttonVariants()}>
                  Finish
                </Link>
              </>
            )}
            {a.state === "finished" && (
              <a
                href={`/api/appraisals/${id}`}
                target="_blank"
                rel="noreferrer"
                className={buttonVariants({ variant: "secondary" })}
              >
                Open PDF
              </a>
            )}
          </div>
        }
      />
      <div className="grid max-w-2xl gap-6">
        {a.state === "to_fill" && a.note && <Alert tone="warning">{`HR sent it back: ${a.note}`}</Alert>}
        {filling ? (
          <ActionForm
            action={fillAppraisalAction.bind(null, id)}
            submit={fillerOf(a.held) === "academic_coordinator" ? "Send to HR" : "Save"}
            keeps
            primary
          >
            <div className="grid w-full gap-4">
              <MarkFields
                points={points}
                before={Object.fromEntries((a.marks ?? []).map((m) => [m.point, m.mark]))}
                wentWell={a.wentWell}
                improve={a.improve}
              />
            </div>
          </ActionForm>
        ) : a.state === "to_fill" ? (
          <p className="text-sm">It is not filled in yet.</p>
        ) : (
          <>
            <Section title="Marks, out of 5">
              <DescriptionList
                inline
                items={[
                  ...a.marks!.map((m) => ({ label: m.point, value: m.mark })),
                  { label: "Average", value: <strong>{average(a.marks!)}</strong> },
                ]}
              />
            </Section>
            <Section title="What went well">
              <p className="text-sm whitespace-pre-line">{a.wentWell}</p>
            </Section>
            <Section title="What to improve">
              <p className="text-sm whitespace-pre-line">{a.improve}</p>
            </Section>
            <p className="text-sm text-muted-foreground">
              {`Filled in by ${a.filledBy ?? "somebody who left"}, ${formatDate(a.filledOn!)}.`}
            </p>
          </>
        )}
      </div>
      {finishes && dialog === "back" && (
        <Dialog title={`Send back to ${a.filledBy ?? "whoever filled it in"}?`} closeHref={here} closeButton={false}>
          <DialogForm action={sendBackAppraisalAction.bind(null, id)} submit="Send back" closeHref={here}>
            <Field label="What to change" required>
              <Textarea name="note" maxLength={1000} rows={3} required />
            </Field>
          </DialogForm>
        </Dialog>
      )}
      {finishes && dialog === "finish" && (
        <Dialog title={`Finish ${a.name}'s appraisal?`} closeHref={here} closeButton={false}>
          <p className="mb-4 text-sm">
            {`${average(a.marks!)} of 5, filled in by ${a.filledBy ?? "somebody who left"} on ${formatDate(a.filledOn!)}. After Finish it never changes${a.userId ? `, and ${a.name} sees it in their login` : ""}.`}
          </p>
          <DialogForm action={finishAppraisalAction.bind(null, id)} submit="Finish" closeHref={here}>
            <Seen value={finishStamp(a, r.salaries)} />
            <Raise
              now={
                <>
                  <Money bare value={now.basic} /> + <Money bare value={now.total - now.basic} /> ={" "}
                  <Money bare value={now.total} />
                </>
              }
            >
              <NewSalary salaries={r.salaries} lists={r.lists} joinedOn={r.member.joinedOn!} today={today()} />
            </Raise>
          </DialogForm>
        </Dialog>
      )}
    </Page>
  );
}
