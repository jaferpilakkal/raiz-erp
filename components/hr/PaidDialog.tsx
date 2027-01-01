import { DialogForm } from "@/components/books/DialogForm";
import { Dialog } from "@/components/Dialog";
import { DateField } from "@/components/ui/date-field";
import { DescriptionList } from "@/components/ui/description-list";
import { Field } from "@/components/ui/field";
import { Select } from "@/components/ui/select";
import { markPaidAction } from "@/lib/actions/hr";
import { today } from "@/lib/db/applications";
import { moneyAccounts } from "@/lib/db/books/owed";
import { db } from "@/lib/db/client";
import { withoutEmail } from "@/lib/db/hr/salaries";
import { formatFils } from "@/lib/format";

/** The accountant has sent the salaries HR finalized (A6): the money leaves the accounts chosen here. */
export async function PaidDialog({
  run,
  of,
  rows,
  institutionId,
  closeHref,
}: {
  run: { id: string; finalizedOn: string; inBooks: boolean };
  /** "Oct 2027", or whose last salary it is. */
  of: string;
  rows: { id: string; name: string; byHand: boolean; bank?: string; iban?: string; line: { net: number } }[];
  institutionId: string;
  closeHref: string;
}) {
  const [accounts, noEmail] = await Promise.all([
    run.inBooks ? moneyAccounts(db(), institutionId, today()) : [],
    withoutEmail(rows.map((r) => r.id)),
  ]);
  const [only] = rows; // a last salary's own account: a month's are on its sheet
  const printed = rows.filter((r) => noEmail.has(r.id)).map((r) => r.name);
  const banks = accounts.filter((a) => a.type === "bank");
  const from = (label: string, field: string, byHand: boolean) => {
    const fils = rows.reduce((s, r) => s + (r.byHand === byHand ? r.line.net : 0), 0);
    const offered = byHand ? accounts : banks;
    return (
      fils > 0 &&
      run.inBooks && (
        <Field label={`${label}, ${formatFils(fils)}, from`} required>
          <Select name={field} defaultValue={offered.length === 1 || byHand ? offered[0]?.id : ""} required>
            <option value="">Choose</option>
            {offered.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </Select>
        </Field>
      )
    );
  };
  return (
    <Dialog title={`Is ${of} paid?`} closeHref={closeHref} closeButton={false}>
      <DialogForm action={markPaidAction.bind(null, run.id)} submit="Paid" closeHref={closeHref}>
        {rows.length === 1 && !only.byHand && only.iban && (
          <DescriptionList
            inline
            items={[
              { label: "Bank", value: only.bank },
              { label: "IBAN", value: only.iban },
            ]}
          />
        )}
        <Field label="Paid on" required>
          <DateField name="paidOn" defaultValue={today()} min={run.finalizedOn} max={today()} required />
        </Field>
        {from("Bank file", "bankFrom", false)}
        {from("By hand", "handFrom", true)}
        {printed.length > 0 && <p className="text-sm">{`No email, HR prints the slip: ${printed.join(", ")}`}</p>}
      </DialogForm>
    </Dialog>
  );
}
