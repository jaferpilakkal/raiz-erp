"use client";

import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { FileInput } from "@/components/ui/file-input";
import { uploadPartAction, type UploadResult } from "@/lib/actions/uploads";
import type { StaffFileKind } from "@/lib/hr/labels";
import { shrinkPhoto } from "@/lib/uploads/shrink";
import { MAX_PART_BYTES, MAX_PARTS, type DocumentKey } from "@/lib/validators/documents";

type Chosen = { token: string; name: string };
const NOT_SENT: UploadResult = { ok: false, message: "Not sent. Check the connection and choose the file again." };

/**
 * One document (owner, 7 Dec 2026, ADR-038): up to two files (the camera's front and back), each sent as it is chosen,
 * a photo shrunk first. The hidden `doc.<key>` box holds their tokens, so a refused submit keeps them; the save joins
 * them into one PDF. `data-shown` is what the form's review page lists: the chosen files' names.
 */
export function DocumentUpload({
  docKey,
  label,
  tokens = "",
  error,
  className,
  fileClassName,
}: {
  /** One of the form's documents, the photo of a bill (Accounts), a staff member's document or a warning's file (HR). */
  docKey: DocumentKey | StaffFileKind | "bill" | "warning";
  label: string;
  /** The tokens a refused submit sent back. */
  tokens?: string;
  error?: string;
  className?: string;
  fileClassName?: string;
}) {
  const [chosen, setChosen] = useState<Chosen[]>(() =>
    tokens
      .split(" ")
      .filter(Boolean)
      .map((token, i) => ({ token, name: `File ${i + 1}, sent` })),
  );
  const [sending, setSending] = useState(false);
  const [refusal, setRefusal] = useState<string | null>(null);
  const id = `doc-${docKey}`;
  const box = useRef<HTMLInputElement>(null);
  // while a file is on its way the box is invalid, so Review (reportValidity) and a section's Save (a native submit)
  // wait for it instead of sending the form without it
  useEffect(() => box.current?.setCustomValidity(sending ? "Wait until the file is sent." : ""), [sending]);

  async function choose(e: React.ChangeEvent<HTMLInputElement>) {
    const input = e.currentTarget;
    const files = [...(input.files ?? [])].slice(0, MAX_PARTS - chosen.length);
    input.value = ""; // the box holds nothing: the files are sent now and kept as tokens
    if (!files.length || sending) return; // one choice at a time
    setRefusal(null);
    setSending(true);
    for (const f of files) {
      const file = await shrinkPhoto(f);
      const sent: UploadResult =
        file.size > MAX_PART_BYTES
          ? { ok: false, message: "The file is larger than 2 MB. Choose a smaller one." }
          : await uploadPartAction(fileForm(file)).catch(() => NOT_SENT);
      if (sent.ok) setChosen((c) => [...c, { token: sent.token, name: f.name }].slice(0, MAX_PARTS));
      else setRefusal(`${f.name}: ${sent.message}`);
    }
    setSending(false);
  }

  const shown = refusal ?? error;
  return (
    <div data-slot="field" className={`grid content-start gap-1 text-sm ${className ?? ""}`}>
      <label htmlFor={id}>
        <span className="font-semibold">{label}</span>
      </label>
      <input
        type="hidden"
        name={`doc.${docKey}`}
        value={chosen.map((c) => c.token).join(" ")}
        data-shown={chosen.map((c) => c.name).join(", ")}
      />
      {chosen.length > 0 && (
        <ul className="grid gap-1">
          {chosen.map((c) => (
            <li key={c.token} className="flex items-center justify-between gap-2">
              <span className="min-w-0 truncate">{c.name}</span>
              <Button
                type="button"
                variant="link"
                aria-label={`Remove ${c.name} from ${label}`}
                onClick={() => setChosen((all) => all.filter((x) => x.token !== c.token))}
              >
                Remove
              </Button>
            </li>
          ))}
        </ul>
      )}
      {chosen.length < MAX_PARTS && (
        <FileInput
          id={id}
          accept="image/*,application/pdf"
          multiple
          ref={box}
          onChange={choose}
          aria-invalid={shown ? true : undefined}
          aria-describedby={`${id}-note`}
          className={fileClassName}
        />
      )}
      <p
        id={`${id}-note`}
        aria-live="polite"
        className={`text-xs ${shown ? "text-destructive" : "text-muted-foreground"}`}
      >
        {sending
          ? "Sending…"
          : (shown ?? (docKey === "bill" ? "" : `A photo, or a PDF up to 2 MB. ${MAX_PARTS} files at most.`))}
      </p>
    </div>
  );
}

function fileForm(file: File) {
  const form = new FormData();
  form.set("file", file);
  return form;
}
