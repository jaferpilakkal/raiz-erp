import Link from "next/link";
import { notFound } from "next/navigation";
import { BooksHeader } from "@/components/books/BooksHeader";
import { DayForm } from "@/components/books/DayForm";
import { DialogForm } from "@/components/books/DialogForm";
import { SettleFlagDialog } from "@/components/books/SettleFlagDialog";
import { Dialog } from "@/components/Dialog";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { DateField } from "@/components/ui/date-field";
import { DateText } from "@/components/ui/date-text";
import { EmptyState } from "@/components/ui/empty-state";
import { Field } from "@/components/ui/field";
import { Textarea } from "@/components/ui/input";
import { Page } from "@/components/ui/page";
import { Select } from "@/components/ui/select";
import { ROW_LINK } from "@/components/ui/table";
import { chooseAccountAction, flagReceiptAction } from "@/lib/actions/books";
import { requireUser } from "@/lib/auth";
import { today } from "@/lib/db/applications";
import { dayPage } from "@/lib/db/books/day";
import { booksScope } from "@/lib/db/books/scope";
import { MODE_LABEL } from "@/lib/db/payments";

/** A4, Day close: the cash counted against the books, each collector, each document of the day, then the day is closed. */
export default async function DayClosePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const user = await requireUser();
  const q = await searchParams;
  const scope = await booksScope(user, typeof q.institution === "string" ? q.institution : undefined);
  if (!scope) notFound();
  const { one } = scope;
  if (one.goLive === null || one.goLive > today())
    return (
      <Page template="list">
        <BooksHeader title="Day close" {...scope} />
        <EmptyState>
          {one.goLive ? (
            <>
              Accounts starts here on <DateText value={one.goLive} />.
            </>
          ) : (
            <>Accounts has not started here yet. The super admin starts it in Setup &amp; categories.</>
          )}
        </EmptyState>
      </Page>
    );

  const asked = typeof q.day === "string" && /^\d{4}-\d\d-\d\d$/.test(q.day) ? q.day : undefined;
  const page = await dayPage(one.id, one.goLive, today(), asked);
  const at = (day: string) => `/accounts/day-close?${new URLSearchParams({ institution: one.id, day })}`;
  const here = at(page.day);
  const choosing = !page.closed && page.documents.find((d) => d.unplaced && d.unplaced === q.choose);
  const flagging = !page.closed && page.documents.find((d) => d.id === q.flag && !d.flag);
  const settling = page.documents.find((d) => d.flag && d.flag.id === q.settle && !d.flag.settledNote);

  return (
    <Page template="list">
      <BooksHeader
        title="Day close"
        {...scope}
        pick={
          <>
            <Field label="Day">
              <DateField
                className="w-auto"
                name="day"
                defaultValue={page.day}
                min={one.goLive}
                max={today()}
                required
              />
            </Field>
            <div className="flex min-h-9 items-center">
              <Badge role={page.closed ? "success" : "warning"} testId="day-state">
                {page.closed ? "Closed" : "Open"}
              </Badge>
            </div>
          </>
        }
      />
      <div className="grid gap-6">
        {page.closed && (
          <p className="text-sm text-muted-foreground">
            Closed by {page.closed.by}, <DateText value={page.closed.at} />
          </p>
        )}
        {page.before && (
          <Alert tone="info">
            Days close in order.{" "}
            <Link href={at(page.before)} className={ROW_LINK}>
              Close <DateText value={page.before} /> first
            </Link>
          </Alert>
        )}
        <DayForm key={here} institutionId={one.id} page={page} modes={MODE_LABEL} here={here} />
      </div>
      {choosing && (
        <Dialog title={`Account of ${choosing.no}`} closeHref={here} closeButton={false}>
          <DialogForm action={chooseAccountAction.bind(null, one.id)} submit="Save" closeHref={here}>
            <input type="hidden" name="item" value={choosing.unplaced!} />
            <Field label="Where the money is" required>
              <Select name="account" defaultValue="" required>
                <option value="">Choose</option>
                {page.places.map((p) => (
                  <option key={p.value} value={p.value}>
                    {p.label}
                  </option>
                ))}
              </Select>
            </Field>
          </DialogForm>
        </Dialog>
      )}
      {flagging && (
        <Dialog title={`Flag ${flagging.no}`} closeHref={here} closeButton={false}>
          <DialogForm action={flagReceiptAction.bind(null, one.id)} submit="Flag" closeHref={here}>
            <input type="hidden" name="entryId" value={flagging.id} />
            <Field
              label="What is not right"
              htmlFor="flag-note"
              hint={`${flagging.collector} sees it in Payments until it is settled.`}
              required
            >
              <Textarea id="flag-note" name="note" required maxLength={300} rows={2} />
            </Field>
          </DialogForm>
        </Dialog>
      )}
      {settling && (
        <SettleFlagDialog
          flag={{ ...settling.flag!, institutionId: one.id, no: settling.no, day: page.day }}
          closeHref={here}
        />
      )}
    </Page>
  );
}
