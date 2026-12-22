// The parts of T5 and T11: the New circular window, the record's fields and the circular a teacher opens.
import Link from "next/link";
import { DialogForm } from "@/components/books/DialogForm";
import { Dialog } from "@/components/Dialog";
import { LinkPending } from "@/components/LinkPending";
import { CircularFor, type ForChoices } from "@/components/teachers/CircularFor";
import { CircularRead } from "@/components/teachers/CircularRead";
import { SmallFile } from "@/components/teachers/SmallFile";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { EmptyState } from "@/components/ui/empty-state";
import { Field } from "@/components/ui/field";
import { Input, Textarea } from "@/components/ui/input";
import { Radio } from "@/components/ui/radio";
import { Section } from "@/components/ui/section";
import { ROW_LINK } from "@/components/ui/table";
import { postCircularAction } from "@/lib/actions/circulars";
import type { AuthUser } from "@/lib/authz";
import { myCirculars, type CircularRow } from "@/lib/db/teachers/circulars";
import { formatDate } from "@/lib/format";

export const SENDER = { academic: "Academic", management: "Management" } as const;

/** A circular's file or link, as its record and its readers open it. */
export const CircularAttachment = ({ c }: { c: { id: string; fileName: string | null; link: string | null } }) => (
  <a
    href={c.fileName ? `/api/teacher-files/circular/${c.id}` : c.link!}
    target="_blank"
    rel="noreferrer"
    className={`${ROW_LINK} break-all`}
  >
    {c.fileName ?? c.link}
  </a>
);

const Words = ({ title, text }: { title?: string; text?: string }) => (
  <>
    <Field label="Title" required>
      <Input name="title" maxLength={150} defaultValue={title} required />
    </Field>
    <Field label="Text" required>
      <Textarea name="text" maxLength={5000} rows={5} defaultValue={text} required />
    </Field>
  </>
);

const Attach = ({ fileName, link }: { fileName?: string | null; link?: string | null }) => (
  <>
    <Field
      label="File"
      hint={`${fileName ? `Now ${fileName}. A new file replaces it. ` : ""}PDF, JPG or PNG, under 2 MB.`}
    >
      <SmallFile name="file" accept=".pdf,.jpg,.jpeg,.png" />
    </Field>
    {fileName && <Checkbox name="removeFile" label="Remove the file" />}
    <Field label="or a link">
      <Input name="link" type="url" maxLength={500} defaultValue={link ?? ""} placeholder="https://" />
    </Field>
  </>
);

/** The record behind the switch (gap 9). */
export const CircularFields = ({ c, seen, choices }: { c: CircularRow; seen: string; choices: ForChoices }) => (
  <>
    <input type="hidden" name="seen" value={seen} />
    <Words title={c.title} text={c.text} />
    {c.readers === "parents" && <CircularFor {...choices} chosen={c.audience} />}
    <Attach fileName={c.fileName} link={c.link} />
  </>
);

/** "New circular" (T5). Its readers start as the tab it was opened from. */
export const NewCircular = ({
  institutionId,
  readers,
  choices,
  closeHref,
}: {
  institutionId: string;
  readers: CircularRow["readers"];
  choices: ForChoices;
  closeHref: string;
}) => (
  <Dialog title="New circular" closeHref={closeHref} closeButton={false}>
    <DialogForm action={postCircularAction.bind(null, institutionId)} submit="Post" closeHref={closeHref}>
      {/* a teachers' circular goes to all of them, so it is not asked whom it is for */}
      <div className="grid gap-4 has-[input[value=teachers]:checked]:[&_[data-for]]:hidden">
        <fieldset className="flex flex-wrap gap-4">
          <legend className="sr-only">Parents or Teachers</legend>
          <Radio label="Parents" name="readers" value="parents" defaultChecked={readers === "parents"} />
          <Radio label="Teachers" name="readers" value="teachers" defaultChecked={readers === "teachers"} />
        </fieldset>
        <Words />
        <CircularFor {...choices} />
        <Attach />
      </div>
    </DialogForm>
  </Dialog>
);

/** A circular as a teacher opens it on My page (T11). */
export const OpenCircular = ({
  c,
}: {
  c: { id: string; title: string; text: string; fileName: string | null; link: string | null; fresh: boolean };
}) => (
  <Dialog title={c.title} closeHref="/my">
    <div className="grid justify-items-start gap-3 text-sm">
      <p className="whitespace-pre-line">{c.text}</p>
      {(c.fileName || c.link) && <CircularAttachment c={c} />}
    </div>
    {c.fresh && <CircularRead id={c.id} />}
  </Dialog>
);

/** T11: the teachers' circulars where the reader teaches, and the one opened; nothing for a login that teaches nowhere. */
export async function MyCirculars({ user, open }: { user: Pick<AuthUser, "id" | "grants">; open?: string | string[] }) {
  const mine = await myCirculars(user);
  if (!mine) return null;
  const opened = mine.rows.find((c) => c.id === open);
  return (
    <Section title="Circulars">
      {mine.rows.length ? (
        <ul className="grid gap-4 text-sm" data-testid="my-circulars">
          {mine.rows.map((c) => (
            <li key={c.id} className="grid justify-items-start gap-1">
              <span className="flex flex-wrap items-center gap-3">
                <Link href={`/my?circular=${c.id}`} scroll={false} prefetch={false} className={ROW_LINK}>
                  {c.title}
                  <LinkPending />
                </Link>
                {c.fresh && <Badge role="info">New</Badge>}
              </span>
              <span className="text-muted-foreground">
                {[
                  SENDER[c.sender],
                  formatDate(c.postedAt.toLocaleDateString("en-CA", { timeZone: "Asia/Dubai" })),
                  ...(mine.several ? [c.institutionName] : []),
                ].join(", ")}
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <EmptyState>None.</EmptyState>
      )}
      {opened && <OpenCircular key={opened.id} c={opened} />}
    </Section>
  );
}
