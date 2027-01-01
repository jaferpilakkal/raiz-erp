import { DialogForm } from "@/components/books/DialogForm";
import { Dialog } from "@/components/Dialog";
import { DateField } from "@/components/ui/date-field";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { setAsideAction } from "@/lib/actions/books";
import { formatFils } from "@/lib/format";

/** "Update" in Account balances: reserved cash, or what the bank holds, from a day on; 0 releases it. */
export function SetAsideDialog({
  institutionId,
  label,
  fils,
  note,
  account,
  day,
  today,
  closeHref,
}: {
  institutionId: string;
  label: string;
  /** What is set aside now, and why. */
  fils: number;
  note: string | null;
  account: string;
  day: string;
  today: string;
  closeHref: string;
}) {
  return (
    <Dialog title={label} closeHref={closeHref} closeButton={false}>
      <DialogForm action={setAsideAction.bind(null, institutionId)} submit="Save" closeHref={closeHref}>
        <input type="hidden" name="account" value={account} />
        <Field label="Amount (AED)" required>
          <Input
            name="amount"
            inputMode="decimal"
            autoComplete="off"
            className="tabular-nums"
            defaultValue={formatFils(fils)}
            required
          />
        </Field>
        <Field label="Date" required>
          <DateField name="fromDay" defaultValue={day} max={today} required />
        </Field>
        <Field label="Note" required>
          <Input name="note" defaultValue={note ?? ""} maxLength={300} required />
        </Field>
      </DialogForm>
    </Dialog>
  );
}
