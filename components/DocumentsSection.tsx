import { DocumentUpload } from "@/components/DocumentUpload";
import { LockSection } from "@/components/LockSection";
import { buttonVariants } from "@/components/ui/button";
import { DescriptionList } from "@/components/ui/description-list";
import type { ActionResult } from "@/lib/actions/auth";
import { signedUrl } from "@/lib/documents/read";
import { DOCUMENTS, type DocumentKey } from "@/lib/validators/documents";

/**
 * The form's or the student's documents behind the switch (screens 5 and 12; "B, view and add", owner, 7 Dec 2026):
 * each one opens by a 5-minute signed URL; unlocked, a document's new files replace it, the others keep theirs.
 */
export function DocumentsSection({
  urls,
  onSave,
  onUnlock,
  closed,
  version,
}: {
  urls: Record<DocumentKey, string | null>;
  onSave: (data: FormData) => Promise<ActionResult>;
  onUnlock: () => Promise<ActionResult>;
  closed?: boolean;
  /** The form's version (screen 5), so a save over someone else's is refused. */
  version?: number;
}) {
  return (
    <LockSection
      title="Documents"
      closed={closed}
      onSave={onSave}
      onUnlock={onUnlock}
      view={
        <DescriptionList
          columns={2}
          items={DOCUMENTS.map((d) => ({
            label: d.label,
            value: urls[d.key] && (
              <a href={urls[d.key]!} target="_blank" rel="noreferrer" className={buttonVariants({ variant: "link" })}>
                Open PDF
              </a>
            ),
          }))}
        />
      }
      fields={
        <div className="grid gap-4 sm:grid-cols-2">
          {DOCUMENTS.map((d) => (
            <DocumentUpload key={d.key} docKey={d.key} label={d.label} />
          ))}
          {version !== undefined && <input type="hidden" name="version" value={version} />}
        </div>
      }
    />
  );
}

/** Each document's 5-minute signed URL, from the record's `<key>DocPath` columns. */
export const documentUrls = async (record: Record<`${DocumentKey}DocPath`, string | null>) =>
  Object.fromEntries(
    await Promise.all(DOCUMENTS.map(async (d) => [d.key, await signedUrl("documents", record[`${d.key}DocPath`])])),
  ) as Record<DocumentKey, string | null>;
