import { DialogForm } from "@/components/books/DialogForm";
import { Dialog } from "@/components/Dialog";
import { SmallFile } from "@/components/teachers/SmallFile";
import { EmptyState } from "@/components/ui/empty-state";
import { Field } from "@/components/ui/field";
import { ROW_LINK } from "@/components/ui/table";
import type { ActionResult } from "@/lib/actions/auth";
import { formatDate } from "@/lib/format";

export const uploadedDay = (at: Date) => at.toLocaleDateString("en-CA", { timeZone: "Asia/Dubai" });

/** A child's report cards on T7: each term that has one. */
export const ReportCardList = ({ cards }: { cards: { id: string; term: number; uploadedAt: Date }[] }) =>
  cards.length ? (
    <ul className="grid gap-3 text-sm" data-testid="student-report-cards">
      {cards.map((c) => (
        <li key={c.id} className="flex items-start justify-between gap-4">
          <span className="grid gap-1">
            <strong>Term {c.term}</strong>
            <span className="text-muted-foreground">Uploaded {formatDate(uploadedDay(c.uploadedAt))}</span>
          </span>
          <a
            href={`/api/teacher-files/report-card/${c.id}`}
            target="_blank"
            rel="noreferrer"
            aria-label={`Open the report card of Term ${c.term}`}
            className={ROW_LINK}
          >
            Open
          </a>
        </li>
      ))}
    </ul>
  ) : (
    <EmptyState>No report card yet.</EmptyState>
  );

/** The Upload or Replace window (T10): one file. */
export function UploadWindow({
  title,
  action,
  accept,
  hint,
  replaces,
  closeHref,
}: {
  title: string;
  action: (prev: ActionResult | undefined, form: FormData) => Promise<ActionResult>;
  accept: string;
  hint: string;
  replaces: boolean;
  closeHref: string;
}) {
  return (
    <Dialog title={title} closeHref={closeHref} closeButton={false}>
      <DialogForm action={action} submit="Save" closeHref={closeHref}>
        <Field label="File" hint={hint}>
          <SmallFile name="file" accept={accept} />
        </Field>
        {replaces && (
          <p className="text-sm text-muted-foreground">
            The old file stays in the record. The parent sees only the newest.
          </p>
        )}
      </DialogForm>
    </Dialog>
  );
}
