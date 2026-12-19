import { and, inArray, isNull } from "drizzle-orm";
import { DialogForm } from "@/components/books/DialogForm";
import { Dialog } from "@/components/Dialog";
import { DateField } from "@/components/ui/date-field";
import { Field } from "@/components/ui/field";
import { Select } from "@/components/ui/select";
import { markPaidAction } from "@/lib/actions/hr";
import { today } from "@/lib/db/applications";
import { moneyAccounts } from "@/lib/db/books/owed";
import { db } from "@/lib/db/client";
import { itsPerson } from "@/lib/db/hr/staff";
import { staffEmployment, staffMember } from "@/lib/db/schema";
import { formatFils } from "@/lib/format";

/** H8, step 3: the bank has sent the money, so it leaves the accounts chosen here. */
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
  rows: { id: string; name: string; lineId?: string; byHand: boolean; line: { net: number } }[];
  institutionId: string;
  closeHref: string;
}) {
  const accounts = run.inBooks ? await moneyAccounts(db(), institutionId, today()) : [];
  const noEmail = new Set(
    (await db()
        .select({ id: staffEmployment.id })
        .from(staffEmployment)
        .innerJoin(staffMember, itsPerson)
        .where(and(isNull(staffMember.email), inArray(staffEmployment.id, rows.map((r) => r.id))))) // prettier-ignore
      .map((m) => m.id),
  );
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
        <Field label="Paid on" required>
          <DateField name="paidOn" defaultValue={today()} min={run.finalizedOn} max={today()} required />
        </Field>
        {from("Bank file", "bankFrom", false)}
        {from("By hand", "handFrom", true)}
        <p className="text-sm text-muted-foreground">
          Press Paid once the bank has sent the money. The 1st of the next month is the last day the law allows.
        </p>
        <p className="text-sm text-muted-foreground">
          Raiz then emails each person their salary slip. Whoever has a login also sees it on My page.
        </p>
        {rows
          .filter((r) => noEmail.has(r.id))
          .map((r) => (
            <p key={r.id} className="text-sm">
              {`${r.name} has no email: `}
              <a href={`/api/salary-slips/${r.lineId}`} target="_blank" rel="noreferrer" className="underline">
                print their slip
              </a>
              .
            </p>
          ))}
      </DialogForm>
    </Dialog>
  );
}
