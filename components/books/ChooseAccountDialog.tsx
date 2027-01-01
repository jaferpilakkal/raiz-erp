import { DialogForm } from "@/components/books/DialogForm";
import { Dialog } from "@/components/Dialog";
import { Field } from "@/components/ui/field";
import { Select } from "@/components/ui/select";
import { chooseAccountAction } from "@/lib/actions/books";
import type { Option } from "@/lib/books/forms";

/** Where a receipt's money is: on Day close (A4), and on Pending settlement (A5) once its day is closed. */
export function ChooseAccountDialog({
  institutionId,
  item,
  no,
  places,
  closeHref,
}: {
  institutionId: string;
  item: string;
  no: string;
  places: Option[];
  closeHref: string;
}) {
  return (
    <Dialog title={`Account of ${no}`} closeHref={closeHref} closeButton={false}>
      <DialogForm action={chooseAccountAction.bind(null, institutionId)} submit="Save" closeHref={closeHref}>
        <input type="hidden" name="item" value={item} />
        <Field label="Where the money is" required>
          <Select name="account" defaultValue="" required>
            <option value="">Choose</option>
            {places.map((p) => (
              <option key={p.value} value={p.value}>
                {p.label}
              </option>
            ))}
          </Select>
        </Field>
      </DialogForm>
    </Dialog>
  );
}
