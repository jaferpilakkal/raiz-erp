import { DialogForm } from "@/components/books/DialogForm";
import { Dialog } from "@/components/Dialog";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { EmptyState } from "@/components/ui/empty-state";
import { Field } from "@/components/ui/field";
import { FileInput } from "@/components/ui/file-input";
import { Textarea } from "@/components/ui/input";
import { Radio } from "@/components/ui/radio";
import { ROW_LINK } from "@/components/ui/table";
import { addRemarkAction } from "@/lib/actions/teachers";
import type { RemarkRow } from "@/lib/db/teachers/remarks";
import { formatDate } from "@/lib/format";

const KINDS = [
  { value: "appreciation", label: "Appreciation", role: "success" },
  { value: "remark", label: "Remark", role: "warning" },
] as const;
const ACCEPT = ".pdf,.jpg,.jpeg,.png";
const FILE_HINT = "PDF, JPG or PNG, under 2 MB.";
const addedOn = (at: Date) => formatDate(at.toLocaleDateString("en-CA", { timeZone: "Asia/Dubai" }));

/** A teacher's remarks as T3 lists them, the newest first. */
export const RemarkList = ({ remarks }: { remarks: RemarkRow[] }) =>
  remarks.length ? (
    <ul className="grid gap-3 text-sm" data-testid="teacher-remarks">
      {remarks.map((r) => {
        const kind = KINDS.find((k) => k.value === r.kind)!;
        return (
          <li key={r.id} className="flex items-start justify-between gap-4">
            <span className="grid min-w-0 justify-items-start gap-1">
              <Badge role={kind.role}>{kind.label}</Badge>
              <span className="whitespace-pre-line">{r.text}</span>
              <span className="text-muted-foreground">
                {[r.addedBy, addedOn(r.addedAt)].filter(Boolean).join(", ")}
              </span>
            </span>
            {r.fileName && (
              <a href={`/api/teacher-files/remark/${r.id}`} target="_blank" rel="noreferrer" className={ROW_LINK}>
                {r.fileName}
              </a>
            )}
          </li>
        );
      })}
    </ul>
  ) : (
    <EmptyState>No remark yet.</EmptyState>
  );

const Kinds = ({ name, chosen, of }: { name: string; chosen: string; of: string }) => (
  <fieldset className="flex flex-wrap gap-4">
    <legend className="sr-only">{of}</legend>
    {KINDS.map((k) => (
      <Radio key={k.value} label={k.label} name={name} value={k.value} defaultChecked={k.value === chosen} />
    ))}
  </fieldset>
);

/** The same remarks behind the switch (gap 10): kind, text and file put right, or one removed. */
export const RemarkFields = ({ remarks, seen }: { remarks: RemarkRow[]; seen: string }) => (
  <>
    <input type="hidden" name="seen" value={seen} />
    {remarks.map((r) => (
      <div key={r.id} className="grid gap-3 border-b border-border pb-4">
        <Kinds name={`kind.${r.id}`} chosen={r.kind} of={`Kind, ${addedOn(r.addedAt)}`} />
        <Field label="Text" required>
          <Textarea name={`text.${r.id}`} defaultValue={r.text} maxLength={2000} rows={3} required />
        </Field>
        <Field label="File" hint={r.fileName ? `Now ${r.fileName}. A new file replaces it. ${FILE_HINT}` : FILE_HINT}>
          <FileInput name={`file.${r.id}`} accept={ACCEPT} />
        </Field>
        <Checkbox name={`gone.${r.id}`} label="Remove" aria-label={`Remove the remark of ${addedOn(r.addedAt)}`} />
      </div>
    ))}
  </>
);

/** The "Add remark" window of T3. */
export function AddRemark({
  institutionId,
  staffId,
  name,
  closeHref,
}: {
  institutionId: string;
  staffId: string;
  name: string;
  closeHref: string;
}) {
  return (
    <Dialog title="Add remark" closeHref={closeHref} closeButton={false}>
      <DialogForm action={addRemarkAction.bind(null, institutionId, staffId)} submit="Save" closeHref={closeHref}>
        <Kinds name="kind" chosen="appreciation" of="Kind" />
        <Field label="Text" required>
          <Textarea name="text" maxLength={2000} rows={3} required />
        </Field>
        <Field label="File" hint={FILE_HINT}>
          <FileInput name="file" accept={ACCEPT} />
        </Field>
        <p className="text-sm text-muted-foreground">{name.split(" ")[0]} gets a bell and sees it on their page.</p>
      </DialogForm>
    </Dialog>
  );
}
