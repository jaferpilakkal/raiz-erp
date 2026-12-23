import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ActionForm } from "@/components/ActionForm";
import { DialogForm } from "@/components/books/DialogForm";
import { Dialog } from "@/components/Dialog";
import { ChildTabs, REQUEST_OUTCOME } from "@/components/family/parts";
import { LinkPending } from "@/components/LinkPending";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { DateField } from "@/components/ui/date-field";
import { DescriptionList } from "@/components/ui/description-list";
import { EmptyState } from "@/components/ui/empty-state";
import { Field } from "@/components/ui/field";
import { FileInput } from "@/components/ui/file-input";
import { Textarea } from "@/components/ui/input";
import { Radio } from "@/components/ui/radio";
import { Section } from "@/components/ui/section";
import { Select } from "@/components/ui/select";
import { Table } from "@/components/ui/table";
import { askLeaveAction, takeBackLeaveAction } from "@/lib/actions/family";
import { requireFamily } from "@/lib/auth/family";
import { today } from "@/lib/db/applications";
import { familyLeave } from "@/lib/db/family/absences";
import { familyTabs } from "@/lib/db/family/children";
import { formatDate, formatMonthName } from "@/lib/format";
import { daysText } from "@/lib/hr/days";

export const metadata: Metadata = { title: "Leave | Raiz" };

const range = (from: string, to: string) =>
  from === to ? formatDate(from) : `${formatDate(from)} to ${formatDate(to)}`;
const schoolDays = (n: number) => (n === 0.5 ? "Half day" : `${daysText(n)} school ${n === 1 ? "day" : "days"}`);

/** P6: the parent's requests for leave, and what the class teacher recorded. */
export default async function LeavePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[]>>;
}) {
  const sp = await searchParams;
  const family = await requireFamily();
  const found = await familyTabs(family, typeof sp.child === "string" ? sp.child : undefined);
  if (!found) notFound();
  const { card, tabs } = found;
  if (!card)
    return (
      <>
        <h1 className="text-2xl font-semibold text-brand-deep">Leave</h1>
        <EmptyState>None of your children is at school now.</EmptyState>
      </>
    );
  const { canAsk, requests, figures, days } = await familyLeave(card, today());
  const here = `/family/leave?child=${card.enrolmentId}`;

  return (
    <>
      <h1 className="text-2xl font-semibold text-brand-deep">Leave</h1>
      <ChildTabs page="/family/leave" tabs={tabs} current={card.enrolmentId} />
      {canAsk ? (
        <Link
          href={`${here}&dialog=ask`}
          scroll={false}
          prefetch={false}
          className={`justify-self-start ${buttonVariants({ variant: "primary", size: "lg" })}`}
        >
          Ask for leave
          <LinkPending />
        </Link>
      ) : (
        <p className="text-sm text-muted-foreground">
          {card.status === "approved"
            ? "Leave can be asked for once the class is given."
            : "Nothing new can be asked: your child is leaving."}
        </p>
      )}
      <Section title="Requests">
        {requests.length ? (
          <ul className="grid divide-y divide-border" data-testid="leave-requests">
            {requests.map((r) => {
              const outcome = REQUEST_OUTCOME[r.outcome ?? "waiting"];
              return (
                <li key={r.id} className="grid justify-items-start gap-1 py-3">
                  <strong className="font-semibold">
                    {range(r.from, r.to)}, {schoolDays(r.days)}
                  </strong>
                  <span className="whitespace-pre-line">{r.reason}</span>
                  <Badge role={outcome.role}>{outcome.word}</Badge>
                  {r.answerReason && <span className="text-sm">{r.answerReason}</span>}
                  {!r.outcome && (
                    <ActionForm action={takeBackLeaveAction.bind(null, card.enrolmentId, r.id)} submit="Take back" />
                  )}
                </li>
              );
            })}
          </ul>
        ) : (
          <EmptyState>No request yet.</EmptyState>
        )}
      </Section>
      <Section title={`Days away, ${formatMonthName(card.startDate)} to ${formatMonthName(card.endDate)}`}>
        <DescriptionList
          columns={3}
          items={[
            { label: "Days away", value: daysText(figures.away) },
            { label: "With approved leave", value: daysText(figures.approved) },
            { label: "Without", value: daysText(figures.without) },
          ]}
        />
        {days.length > 0 && (
          <Table
            label="Days away"
            testId="days-away"
            rows={days}
            rowId={(a) => a.id}
            empty={null}
            columns={[
              {
                key: "date",
                header: "Date",
                cell: (a) => <span className="whitespace-nowrap">{formatDate(a.day)}</span>,
              },
              { key: "day", header: "Day", cell: (a) => (a.half ? "Half day" : "Full day") },
              { key: "reason", header: "Reason", cell: (a) => a.reason ?? "Not told" },
              { key: "leave", header: "Leave", cell: (a) => (a.approved ? "Approved" : "None") },
            ]}
          />
        )}
      </Section>
      {sp.dialog === "ask" && canAsk && (
        <Dialog title="Ask for leave" closeHref={here} closeButton={false}>
          <DialogForm action={askLeaveAction} submit="Send" closeHref={here}>
            <Field label="Child" required>
              <Select name="enrolmentId" defaultValue={card.enrolmentId}>
                {tabs.map((t) => (
                  <option key={t.enrolmentId} value={t.enrolmentId}>
                    {t.name}
                  </option>
                ))}
              </Select>
            </Field>
            <fieldset className="flex flex-wrap gap-6">
              <legend className="sr-only">Length</legend>
              <Radio label="Full days" name="length" value="days" defaultChecked className="min-h-11" />
              <Radio label="Half day" name="length" value="half" className="min-h-11" />
            </fieldset>
            <Field label="From" required>
              <DateField name="from" required />
            </Field>
            <Field label="To" required hint="Half a day is the From date alone.">
              <DateField name="to" />
            </Field>
            <Field label="Reason" required>
              <Textarea name="reason" rows={2} maxLength={300} required />
            </Field>
            <Field label="Doctor’s note" hint="PDF, JPG or PNG, under 2 MB.">
              <FileInput name="file" accept=".pdf,.jpg,.jpeg,.png" />
            </Field>
          </DialogForm>
        </Dialog>
      )}
    </>
  );
}
