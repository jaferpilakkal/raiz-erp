import { asc } from "drizzle-orm";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Card, cardTable } from "@/components/Card";
import { choiceClass, Field, fileClass, inputClass, legendClass } from "@/components/Field";
import { LinkPending } from "@/components/LinkPending";
import { LockSection } from "@/components/LockSection";
import { recordGrid, Val } from "@/components/RecordSections";
import { buttonVariants } from "@/components/ui/button";
import { Empty } from "@/components/ui/empty";
import { NumberFormat } from "@/components/ui/number-format";
import { Tag } from "@/components/ui/tag";
import { saveInstitutionAction, saveReceiptSettingsAction } from "@/lib/actions/masters";
import { unlockAction } from "@/lib/actions/unlock";
import { DEFAULT_ADMISSION_NO_FORMAT } from "@/lib/applications/admission-no";
import { requireUser } from "@/lib/auth";
import { authorize } from "@/lib/authz";
import { currentYear, today } from "@/lib/db/applications";
import { db } from "@/lib/db/client";
import { nextNumber } from "@/lib/db/numbers";
import { suggestAdmissionNo } from "@/lib/db/review";
import { institution, institutionProgram, program } from "@/lib/db/schema";
import { signedUrl } from "@/lib/documents/read";
import { formatIban, formatTrn } from "@/lib/format";
import { ProgramCatalogue } from "./program-catalogue";

const Asset = ({ url, alt }: { url: string | null; alt: string }) =>
  url ? (
    // eslint-disable-next-line @next/next/no-img-element -- a private image through a 5-minute signed URL
    <img src={url} alt={alt} className="max-h-12 max-w-full rounded-md border object-contain" />
  ) : (
    <Empty />
  );

// F7's note on the receipt and credit-note formats
const NUMBER_NOTE =
  "{T} is the term of the payment date: up to 30 June 1 (payments before the year starts included), July–December 2, " +
  "from 1 January 3. A year token is required: {YYYY} or {YY}, the academic year. {N…} is the counter, which restarts " +
  "each academic year and is never reused. A changed format affects the next number only; issued numbers never change.";

export default async function InstitutionsPage({ searchParams }: { searchParams: Promise<{ id?: string }> }) {
  // the layout checks too, but a layout can be skipped on client navigation; this page now signs image URLs
  if (!authorize(await requireUser(), "masters.manage").ok) notFound();
  const { id } = await searchParams;
  const [insts, programs, links] = await Promise.all([
    db().select().from(institution).orderBy(asc(institution.name)),
    db().select().from(program).orderBy(asc(program.name)),
    db().select().from(institutionProgram),
  ]);
  const runs = (i: string) => programs.filter((p) => links.some((l) => l.institutionId === i && l.programId === p.id));
  const sel = id === "new" ? undefined : (insts.find((i) => i.id === id) ?? insts[0]);
  const ran = sel ? runs(sel.id) : [];
  const year = await currentYear();
  const [logoUrl, letterheadUrl, nextNo, nextReceipt, nextCredit] = await Promise.all([
    signedUrl("institution-assets", sel?.logoPath ?? null),
    signedUrl("institution-assets", sel?.letterheadPath ?? null),
    sel && year ? suggestAdmissionNo(year.id, sel.id) : null,
    sel && year ? nextNumber(sel.id, "receipt", year.id, today()) : null,
    sel && year ? nextNumber(sel.id, "credit_note", year.id, today()) : null,
  ]);

  return (
    <>
      <div className="grid items-start gap-5 md:grid-cols-2">
        <Card title="Institutions">
          <table className={cardTable}>
            <thead>
              <tr>
                <th>Name</th>
                <th>Programs</th>
              </tr>
            </thead>
            <tbody>
              {insts.map((i) => (
                <tr key={i.id} className={`border-t ${i.id === sel?.id ? "bg-accent" : ""}`}>
                  <td>
                    <Link
                      prefetch={false}
                      href={`?id=${i.id}`}
                      className="font-medium text-primary underline-offset-4 hover:underline"
                    >
                      {i.name}
                      <LinkPending />
                    </Link>
                    {i.isMain && (
                      <span className="ml-2">
                        <Tag>Main</Tag>
                      </span>
                    )}
                  </td>
                  <td>
                    {runs(i.id)
                      .map((p) => p.name)
                      .join(", ") || <Empty />}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <Link prefetch={false} href="?id=new" className={`mt-4 ${buttonVariants({ variant: "outline" })}`}>
            + Institution
            <LinkPending />
          </Link>
        </Card>

        <div className="grid gap-5">
          <LockSection
            key={sel?.id ?? "new"}
            title={sel?.name ?? "New institution"}
            onUnlock={unlockAction.bind(null, "masters", "institution", sel?.id)}
            onSave={saveInstitutionAction.bind(null, sel?.id)}
            view={
              sel ? (
                <dl className={`${recordGrid} grid-cols-2`}>
                  <Val label="Short code">{sel.shortCode}</Val>
                  <Val label="Trade licence no.">{sel.tradeLicenceNo}</Val>
                  <Val label="Address">{sel.address}</Val>
                  <Val label="Programs run here">{ran.map((p) => p.name).join(", ")}</Val>
                  <Val label="Admission numbers">
                    {year ? (
                      <NumberFormat next={nextNo} template={sel.admissionNoFormat} first={sel.admissionNoStart} />
                    ) : (
                      `${sel.admissionNoFormat}, first number ${sel.admissionNoStart}`
                    )}
                  </Val>
                  <Val label="Logo">
                    <Asset url={logoUrl} alt={`${sel.name} logo`} />
                  </Val>
                  <Val label="Letterhead">
                    <Asset url={letterheadUrl} alt={`${sel.name} letterhead`} />
                  </Val>
                </dl>
              ) : (
                <p className="text-sm text-muted-foreground">Switch on to add the new institution.</p>
              )
            }
            fields={
              <div className="grid grid-cols-2 gap-4">
                <Field label="Name">
                  <input name="name" defaultValue={sel?.name} required className={inputClass} />
                </Field>
                <Field label="Short code">
                  <input name="shortCode" defaultValue={sel?.shortCode} required className={inputClass} />
                </Field>
                <Field label="Trade licence no.">
                  <input name="tradeLicenceNo" defaultValue={sel?.tradeLicenceNo ?? ""} className={inputClass} />
                </Field>
                <Field label="Address">
                  <input name="address" defaultValue={sel?.address ?? ""} className={inputClass} />
                </Field>
                <Field label="Admission number format ({YYYY} or {YY} for the year, {NNN} for the counter)">
                  <input
                    name="admissionNoFormat"
                    defaultValue={sel?.admissionNoFormat ?? DEFAULT_ADMISSION_NO_FORMAT}
                    required
                    spellCheck={false}
                    className={inputClass}
                  />
                </Field>
                <Field label="First number (the counter starts here; numbers already given never change)">
                  <input
                    name="admissionNoStart"
                    type="number"
                    min={1}
                    max={999999}
                    defaultValue={sel?.admissionNoStart ?? 1}
                    required
                    className={inputClass}
                  />
                </Field>
                <Field label="Logo (JPEG, PNG or WebP, up to 2 MB)">
                  <input type="file" name="logo" accept="image/png,image/jpeg,image/webp" className={fileClass} />
                </Field>
                <Field label="Letterhead (printed at the top of the admission letter)">
                  <input type="file" name="letterhead" accept="image/png,image/jpeg,image/webp" className={fileClass} />
                </Field>
                <fieldset className="col-span-2 text-sm">
                  <legend className={legendClass}>Programs run here</legend>
                  {programs.map((p) => (
                    <label key={p.id} className={choiceClass}>
                      <input type="checkbox" name={`programs.${p.id}`} defaultChecked={ran.includes(p)} /> {p.name}
                    </label>
                  ))}
                  <p className="mt-1 text-xs text-muted-foreground">
                    Or create a new program in the{" "}
                    <a
                      href="#program-catalogue"
                      className="font-medium text-primary underline-offset-4 hover:underline"
                    >
                      program catalogue
                    </a>{" "}
                    below: switch it on, fill + Program and tick this institution.
                  </p>
                </fieldset>
              </div>
            }
          />
          {sel && (
            <LockSection
              key={`${sel.id}-receipts`}
              title={`${sel.name} · Receipts`}
              onUnlock={unlockAction.bind(null, "masters", "receipts", sel.id)}
              onSave={saveReceiptSettingsAction.bind(null, sel.id)}
              view={
                <>
                  <dl className={`${recordGrid} grid-cols-2`}>
                    <Val label="TRN">{sel.trn ? formatTrn(sel.trn) : null}</Val>
                    <Val label="VAT">5%, included in every fee, tuition too</Val>
                    <Val label="Receipt number format">
                      {year ? (
                        <NumberFormat next={nextReceipt} template={sel.receiptNoFormat} first={sel.receiptNoStart} />
                      ) : (
                        `${sel.receiptNoFormat}, first number ${sel.receiptNoStart}`
                      )}
                    </Val>
                    <Val label="Credit note format">
                      {year ? (
                        <NumberFormat next={nextCredit} template={sel.creditNoteFormat} first={sel.creditNoteStart} />
                      ) : (
                        `${sel.creditNoteFormat}, first number ${sel.creditNoteStart}`
                      )}
                    </Val>
                    <Val label="Bank · account name">
                      {[sel.bankName, sel.bankAccountName].filter(Boolean).join(" · ")}
                    </Val>
                    <Val label="Account no. · IBAN">
                      {[sel.bankAccountNo, sel.iban ? formatIban(sel.iban) : null].filter(Boolean).join(" · ")}
                    </Val>
                  </dl>
                  <p className="mt-4 text-xs text-muted-foreground">{NUMBER_NOTE}</p>
                </>
              }
              fields={
                <div className="grid grid-cols-2 gap-4">
                  <Field label="TRN (15 digits)">
                    <input name="trn" defaultValue={sel.trn ?? ""} inputMode="numeric" className={inputClass} />
                  </Field>
                  <p className="self-end pb-2 text-sm text-muted-foreground">
                    VAT 5%, included in every fee, tuition too
                  </p>
                  <Field label="Receipt number format ({T} for the term)">
                    <input
                      name="receiptNoFormat"
                      defaultValue={sel.receiptNoFormat}
                      required
                      spellCheck={false}
                      className={inputClass}
                    />
                  </Field>
                  <Field label="First number">
                    <input
                      name="receiptNoStart"
                      type="number"
                      min={1}
                      max={999999}
                      defaultValue={sel.receiptNoStart}
                      required
                      className={inputClass}
                    />
                  </Field>
                  <Field label="Credit note format">
                    <input
                      name="creditNoteFormat"
                      defaultValue={sel.creditNoteFormat}
                      required
                      spellCheck={false}
                      className={inputClass}
                    />
                  </Field>
                  <Field label="First number">
                    <input
                      name="creditNoteStart"
                      type="number"
                      min={1}
                      max={999999}
                      defaultValue={sel.creditNoteStart}
                      required
                      className={inputClass}
                    />
                  </Field>
                  <Field label="Bank">
                    <input name="bankName" defaultValue={sel.bankName ?? ""} className={inputClass} />
                  </Field>
                  <Field label="Account name">
                    <input name="bankAccountName" defaultValue={sel.bankAccountName ?? ""} className={inputClass} />
                  </Field>
                  <Field label="Account no.">
                    <input name="bankAccountNo" defaultValue={sel.bankAccountNo ?? ""} className={inputClass} />
                  </Field>
                  <Field label="IBAN">
                    <input name="iban" defaultValue={sel.iban ?? ""} spellCheck={false} className={inputClass} />
                  </Field>
                  <p className="col-span-2 text-xs text-muted-foreground">{NUMBER_NOTE}</p>
                </div>
              }
            />
          )}
        </div>
      </div>
      <div id="program-catalogue" className="scroll-mt-4">
        <ProgramCatalogue />
      </div>
    </>
  );
}
