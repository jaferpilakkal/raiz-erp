import { asc, eq, inArray } from "drizzle-orm";
import { Plus } from "lucide-react";
import type { ReactNode } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { LinkPending } from "@/components/LinkPending";
import { LockSection } from "@/components/LockSection";
import { InUse } from "@/components/NameFields";
import { NumberSetting } from "@/components/NumberSetting";
import { localPhone, PhoneInput } from "@/components/PhoneInput";
import { buttonVariants } from "@/components/ui/button";
import { OpenRecord, BesideRecord } from "@/components/ui/open-record";
import { ROW_LINK } from "@/components/ui/table";
import { DescriptionList } from "@/components/ui/description-list";
import { Empty } from "@/components/ui/empty";
import { EmptyState } from "@/components/ui/empty-state";
import { Field } from "@/components/ui/field";
import { FileInput } from "@/components/ui/file-input";
import { Help, Hint } from "@/components/ui/help";
import { Input } from "@/components/ui/input";
import { InstitutionName } from "@/components/ui/institution-name";
import { NameList } from "@/components/ui/name-list";
import { Section } from "@/components/ui/section";
import { Tag } from "@/components/ui/tag";
import { saveInstitutionAction, saveReceiptSettingsAction } from "@/lib/actions/masters";
import { unlockAction } from "@/lib/actions/unlock";
import { requireUser } from "@/lib/auth";
import { institutionsFor, may } from "@/lib/authz";
import { today } from "@/lib/db/applications";
import { openingYears } from "@/lib/db/years";
import { db } from "@/lib/db/client";
import { nextNumber, seriesYear } from "@/lib/db/numbers";
import { suggestAdmissionNo } from "@/lib/db/review";
import { institution, numberCounter, program } from "@/lib/db/schema";
import { signedUrl } from "@/lib/documents/read";
import { bitsOf, monthName, termOf, type FeeYear } from "@/lib/fees/terms";
import { formatIban, formatPhone, formatTrn } from "@/lib/format";
import { AreasSection } from "./areas-section";
import { LocationFields } from "./location-fields";
import { NextGradeSection } from "./next-grade-section";
import { ProgramsSection } from "./programs-section";
import { YearsSection } from "./years-section";

const Asset = ({ url, alt }: { url: string | null; alt: string }) =>
  url ? (
    // eslint-disable-next-line @next/next/no-img-element -- a private image through a 5-minute signed URL
    <img src={url} alt={alt} className="max-h-12 max-w-full rounded-md border object-contain" />
  ) : (
    <Empty />
  );

// F7's rules for the receipt and credit-note formats, behind one `?` (the same words in the section and its form)
const NoYear = "No current academic year";
const lastMonth = (y: FeeYear, term: 1 | 2) => monthName(bitsOf(y.termMonths[term - 1]).at(-1)!, y.startDate);
const NumberHelp = ({ terms, year }: { terms?: FeeYear | null; year: { label: string } | null }) => (
  <ul className="list-disc space-y-1 ml-4">
    {terms && (
      <li>
        {"{T}"} stands for the term of the payment date: 1 up to the end of {lastMonth(terms, 1)} (payments before the
        year starts too), 2 up to the end of {lastMonth(terms, 2)}, then 3.
      </li>
    )}
    <li>
      The year is required: {"{YYYY}"} or {"{YY}"}, the academic year the money is received in, whichever year it is
      for.
    </li>
    <li>The counter, like {"{NNNN}"}, restarts each academic year and is never reused.</li>
    {year && <li>The first number is that of {year.label}. A new year starts at 1.</li>}
    <li>A changed format applies to the next number only; issued numbers never change.</li>
  </ul>
);

/** A number format as a plain example ("RZG-2027-001"); the tokens and the first number live in its help text. */
const NumberExample = ({
  next,
  template,
  first,
  label,
  children,
}: {
  next: string;
  template: string;
  first: number;
  label: string;
  children?: ReactNode;
}) => (
  <span className="inline-flex items-start gap-2">
    <span>{next}</span>
    <Help label={label}>
      <p className="mb-2">
        Format <span className="font-mono">{template}</span>, starts at {first}.
      </p>
      {children}
    </Help>
  </span>
);

export default async function InstitutionsPage({
  searchParams,
}: {
  searchParams: Promise<{ id?: string; rereg?: string }>;
}) {
  // the layout checks too, but a layout can be skipped on client navigation; this page now signs image URLs
  const user = await requireUser();
  const shared = may(user, "masters.manage"); // a Super Admin: shared setup; an institution admin: read-only details
  if (!shared && !may(user, "institution.settings")) notFound();
  const { id, rereg } = await searchParams;
  const mine = institutionsFor(user, "institution.settings"); // null: all
  const [insts, programs] = await Promise.all([
    db()
      .select()
      .from(institution)
      .where(mine ? inArray(institution.id, [...mine]) : undefined)
      .orderBy(asc(institution.name)),
    db()
      .select()
      .from(program)
      .where(mine ? inArray(program.institutionId, [...mine]) : undefined)
      .orderBy(asc(program.name)),
  ]);
  const sel = id === "new" && shared ? undefined : (insts.find((i) => i.id === id) ?? insts[0]);
  // on a phone the list stands alone until one is picked; a login with one institution has nothing to pick
  const back = insts.length > 1 ? { href: "/masters", label: "Institutions" } : undefined;
  const day = today();
  const [year] = sel ? await openingYears([sel.id], day) : [];
  const money = sel ? await seriesYear(db(), sel.id, day) : null; // the year today's receipts and credit notes count in
  const [logoUrl, letterheadUrl, nextNo, nextReceipt, nextCredit, counters] = await Promise.all([
    signedUrl("institution-assets", sel?.logoPath ?? null),
    signedUrl("institution-assets", sel?.letterheadPath ?? null),
    sel && year ? suggestAdmissionNo(year.id, sel.id) : null,
    money && nextNumber(money, "receipt", day),
    money && nextNumber(money, "credit_note", day),
    money
      ? db()
          .select({ kind: numberCounter.kind, last: numberCounter.last })
          .from(numberCounter)
          .where(eq(numberCounter.academicYearId, money.id))
      : [],
  ]);
  // the live preview of a changed format (NumberSetting) needs the year's start, today's term and the counters used
  const startOf = (y: { startDate: string } | null | undefined) => (y ? Number(y.startDate.slice(0, 4)) : null);
  const term = money ? termOf(day, money) : 1;
  const floorOf = (kind: "receipt" | "credit_note") => (counters.find((c) => c.kind === kind)?.last ?? 0) + 1;

  return (
    <>
      <div className="grid items-start gap-5 md:grid-cols-[14rem_1fr]">
        <BesideRecord>
          <Section title="Institutions">
            <ul className="flex flex-col gap-1 text-sm">
              {insts.map((i) => (
                <li key={i.id} className={`rounded-md px-3 py-2 ${i.id === sel?.id ? "bg-accent" : ""}`}>
                  <div className="flex flex-wrap items-center gap-2">
                    <Link
                      prefetch={false}
                      href={`?id=${i.id}`}
                      aria-current={i.id === sel?.id ? "true" : undefined}
                      className={ROW_LINK}
                    >
                      <InstitutionName name={i.name} />
                      <LinkPending />
                    </Link>
                    {i.isMain && <Tag>Main</Tag>}
                    {!i.isActive && <Tag>Not in use</Tag>}
                  </div>
                  <NameList
                    names={programs.filter((p) => p.institutionId === i.id).map((p) => p.name)}
                    noun="program"
                  />
                </li>
              ))}
            </ul>
            {shared && (
              <Link prefetch={false} href="?id=new" className={buttonVariants({ variant: "secondary" })}>
                <Plus aria-hidden="true" />
                Add institution
                <LinkPending />
              </Link>
            )}
          </Section>
        </BesideRecord>

        <OpenRecord id="institution" back={back} chosen={!!id}>
          <LockSection
            key={sel?.id ?? "new"}
            title={sel?.name ?? "New institution"}
            grid
            closed={!shared}
            onUnlock={unlockAction.bind(null, "masters", "institution", sel?.id)}
            onSave={saveInstitutionAction.bind(null, sel?.id)}
            view={
              sel ? (
                <DescriptionList
                  inline
                  items={[
                    { label: "In use", value: sel.isActive ? "Yes" : <Tag>Not in use</Tag> },
                    { label: "Short code", value: sel.shortCode },
                    { label: "Trade licence no.", value: sel.tradeLicenceNo },
                    { label: "Address", value: sel.address },
                    { label: "Phone number", value: sel.phone && formatPhone(sel.phone) },
                    {
                      label: "Admission numbers",
                      value: (
                        <NumberExample
                          label="admission number format"
                          next={(year ? nextNo : NoYear) ?? "No numbers left in this format: set a longer one."}
                          template={sel.admissionNoFormat}
                          first={sel.admissionNoStart}
                        />
                      ),
                    },
                    {
                      label: "Map location",
                      value:
                        sel.mapLat !== null && sel.mapLng !== null ? (
                          <span className="tabular-nums">
                            {sel.mapLat}, {sel.mapLng}
                          </span>
                        ) : null,
                    },
                    { label: "Logo", value: <Asset url={logoUrl} alt={`${sel.name} logo`} /> },
                    { label: "Letterhead", value: <Asset url={letterheadUrl} alt={`${sel.name} letterhead`} /> },
                  ]}
                />
              ) : (
                <EmptyState>No institution saved yet.</EmptyState>
              )
            }
            fields={
              <>
                <Field label="Name" required>
                  <Input name="name" defaultValue={sel?.name} required />
                </Field>
                <Field label="Short code" required>
                  <Input name="shortCode" defaultValue={sel?.shortCode} required />
                </Field>
                {sel && (
                  <Field label="In use" hint="Switched off, it is not on the parent form or the office's new entries.">
                    <InUse name="inUse" defaultChecked={sel.isActive} className="self-start" />
                  </Field>
                )}
                <Field label="Trade licence no.">
                  <Input name="tradeLicenceNo" defaultValue={sel?.tradeLicenceNo ?? ""} />
                </Field>
                <Field label="Address">
                  <Input name="address" defaultValue={sel?.address ?? ""} />
                </Field>
                <Field
                  label="Phone number"
                  htmlFor="institution-phone"
                  hint="Parents see it on the form, emails and documents."
                >
                  <PhoneInput id="institution-phone" name="phone" defaultValue={localPhone(sel?.phone)} />
                </Field>
                <NumberSetting
                  formatName="admissionNoFormat"
                  kind="admissionNo"
                  formatLabel="Admission number format"
                  formatDefault={sel?.admissionNoFormat ?? ""}
                  startName="admissionNoStart"
                  startDefault={sel?.admissionNoStart ?? 1}
                  yearStart={startOf(year)}
                  term={1}
                  floor={1}
                  next={nextNo}
                  helpLabel="admission number format"
                  help={
                    <ul className="list-disc space-y-1 ml-4">
                      <li>
                        The year is {"{YYYY}"} or {"{YY}"}; the counter is {"{NNN}"}, as many N as digits.
                      </li>
                      <li>The counter starts at the first number; numbers already given never change.</li>
                    </ul>
                  }
                />
                <LocationFields lat={sel?.mapLat ?? null} lng={sel?.mapLng ?? null} />
                <Field label="Logo">
                  <FileInput name="logo" accept="image/png,image/jpeg,image/webp" />
                </Field>
                <Field
                  label="Letterhead"
                  hint={<Hint label="letterhead">Printed at the top of the admission letter.</Hint>}
                >
                  <FileInput name="letterhead" accept="image/png,image/jpeg,image/webp" />
                </Field>
              </>
            }
          />
          {sel && (
            <LockSection
              key={`${sel.id}-receipts`}
              title="Receipts"
              grid
              fold
              onUnlock={unlockAction.bind(null, "masters", "receipts", sel.id)}
              onSave={saveReceiptSettingsAction.bind(null, sel.id)}
              view={
                <DescriptionList
                  inline
                  items={[
                    { label: "TRN", value: sel.trn ? formatTrn(sel.trn) : null },
                    { label: "VAT", value: "5%, included in all fees" },
                    {
                      label: "Receipt number format",
                      value: (
                        <NumberExample
                          label="receipt number format"
                          next={(money ? nextReceipt : NoYear) ?? "No numbers left in this format: set a longer one."}
                          template={sel.receiptNoFormat}
                          first={money?.receiptStart ?? 1}
                        >
                          <NumberHelp terms={money} year={money} />
                        </NumberExample>
                      ),
                    },
                    {
                      label: "Credit note format",
                      value: (
                        <NumberExample
                          label="credit note format"
                          next={(money ? nextCredit : NoYear) ?? "No numbers left in this format: set a longer one."}
                          template={sel.creditNoteFormat}
                          first={money?.creditNoteStart ?? 1}
                        >
                          <NumberHelp year={money} />
                        </NumberExample>
                      ),
                    },
                    { label: "Bank name", value: sel.bankName },
                    { label: "Account name", value: sel.bankAccountName },
                    { label: "Account no.", value: sel.bankAccountNo },
                    { label: "IBAN", value: sel.iban ? formatIban(sel.iban) : null },
                  ]}
                />
              }
              fields={
                <>
                  {money && <input type="hidden" name="year.id" value={money.id} />}
                  <Field label="TRN">
                    <Input name="trn" defaultValue={sel.trn ?? ""} inputMode="numeric" />
                  </Field>
                  <Field label="VAT">
                    <Input value="5%, included in all fees" disabled readOnly />
                  </Field>
                  <NumberSetting
                    formatName="receiptNoFormat"
                    kind="receipt"
                    formatLabel="Receipt number format"
                    formatDefault={sel.receiptNoFormat}
                    startName={money && "year.receiptStart"}
                    startDefault={money?.receiptStart ?? 1}
                    yearStart={startOf(money)}
                    term={term}
                    floor={floorOf("receipt")}
                    next={nextReceipt}
                    helpLabel="receipt number format"
                    help={<NumberHelp terms={money} year={money} />}
                  />
                  <NumberSetting
                    formatName="creditNoteFormat"
                    kind="creditNote"
                    formatLabel="Credit note format"
                    formatDefault={sel.creditNoteFormat}
                    startName={money && "year.creditNoteStart"}
                    startDefault={money?.creditNoteStart ?? 1}
                    yearStart={startOf(money)}
                    term={term}
                    floor={floorOf("credit_note")}
                    next={nextCredit}
                    helpLabel="credit note format"
                    help={<NumberHelp year={money} />}
                  />
                  <Field label="Bank name">
                    <Input name="bankName" defaultValue={sel.bankName ?? ""} />
                  </Field>
                  <Field label="Account name">
                    <Input name="bankAccountName" defaultValue={sel.bankAccountName ?? ""} />
                  </Field>
                  <Field label="Account no.">
                    <Input name="bankAccountNo" defaultValue={sel.bankAccountNo ?? ""} />
                  </Field>
                  <Field label="IBAN">
                    <Input name="iban" defaultValue={sel.iban ?? ""} spellCheck={false} />
                  </Field>
                </>
              }
            />
          )}
        </OpenRecord>
      </div>
      {/* the chosen institution's own (ADR-048); the keys give each institution's box a switch of its own */}
      {/* an institution admin reads the academic years only, for their row's re-registration (Y1) */}
      {sel && (
        <div className="contents" data-record={back && !id ? "first" : undefined}>
          {shared && <ProgramsSection key={`${sel.id}-programs`} institution={sel} />}
          {shared && <NextGradeSection key={`${sel.id}-next-grade`} institution={sel} />}
          <YearsSection key={`${sel.id}-years`} institution={sel} user={user} shared={shared} asking={!!rereg} />
          {shared && <AreasSection key={`${sel.id}-areas`} institution={sel} />}
        </div>
      )}
    </>
  );
}
