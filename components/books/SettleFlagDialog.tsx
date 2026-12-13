import { DialogForm } from "@/components/books/DialogForm";
import { Dialog } from "@/components/Dialog";
import { DateText } from "@/components/ui/date-text";
import { Field } from "@/components/ui/field";
import { Textarea } from "@/components/ui/input";
import { MetaList } from "@/components/ui/meta-list";
import { settleFlagAction } from "@/lib/actions/books";

/** Settles a flag with a note: on Day close (A4) and on Payments, where the collector sees their own. */
export function SettleFlagDialog({
  flag,
  closeHref,
}: {
  flag: { id: string; institutionId: string; no: string; day: string; note: string };
  closeHref: string;
}) {
  return (
    <Dialog title="Settle this flag" closeHref={closeHref} closeButton={false}>
      <div className="mb-4 grid gap-1 text-sm">
        <MetaList>
          {flag.no}
          <DateText value={flag.day} />
        </MetaList>
        <p>{flag.note}</p>
      </div>
      <DialogForm action={settleFlagAction.bind(null, flag.institutionId)} submit="Settle" closeHref={closeHref}>
        <input type="hidden" name="flagId" value={flag.id} />
        <Field label="How it was settled" htmlFor="settle-note" required>
          <Textarea id="settle-note" name="note" required maxLength={300} rows={2} />
        </Field>
      </DialogForm>
    </Dialog>
  );
}
