import { asc } from "drizzle-orm";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Field, inputClass } from "@/components/Field";
import { LinkPending } from "@/components/LinkPending";
import { LockSection } from "@/components/LockSection";
import { saveInstitutionAction } from "@/lib/actions/masters";
import { DEFAULT_ADMISSION_NO_FORMAT } from "@/lib/applications/admission-no";
import { requireUser } from "@/lib/auth";
import { authorize } from "@/lib/authz";
import { currentYear } from "@/lib/db/applications";
import { db } from "@/lib/db/client";
import { suggestAdmissionNo } from "@/lib/db/review";
import { institution, institutionProgram, program } from "@/lib/db/schema";
import { signedUrl } from "@/lib/documents/read";
import { ProgramCatalogue } from "./program-catalogue";

const Asset = ({ url, alt }: { url: string | null; alt: string }) =>
  url ? (
    // eslint-disable-next-line @next/next/no-img-element -- a private image through a 5-minute signed URL
    <img src={url} alt={alt} className="max-h-12 max-w-full border object-contain" />
  ) : (
    <>Not uploaded yet</>
  );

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
  const [logoUrl, letterheadUrl, nextNo] = await Promise.all([
    signedUrl("institution-assets", sel?.logoPath ?? null),
    signedUrl("institution-assets", sel?.letterheadPath ?? null),
    sel && year ? suggestAdmissionNo(year.id, sel.id) : null,
  ]);

  return (
    <>
      <div className="grid gap-4 md:grid-cols-2">
        <section className="rounded-xl border bg-card p-4">
          <h2 className="mb-3 font-medium">Institutions</h2>
          <table className="w-full text-left text-sm">
            <thead>
              <tr>
                <th>Name</th>
                <th>Programs</th>
              </tr>
            </thead>
            <tbody>
              {insts.map((i) => (
                <tr key={i.id} className={i.id === sel?.id ? "bg-neutral-100" : undefined}>
                  <td>
                    <Link prefetch={false} href={`?id=${i.id}`} className="font-medium">
                      {i.name}
                      <LinkPending />
                    </Link>
                    {i.isMain && <span className="ml-2 text-xs text-neutral-500">main</span>}
                  </td>
                  <td>
                    {runs(i.id)
                      .map((p) => p.name)
                      .join(", ") || "—"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <Link
            prefetch={false}
            href="?id=new"
            className="mt-3 inline-block rounded-lg border border-input bg-card px-3 py-1.5 font-medium hover:bg-muted text-sm"
          >
            + Institution
            <LinkPending />
          </Link>
        </section>

        <LockSection
          key={sel?.id ?? "new"}
          title={sel?.name ?? "New institution"}
          onSave={saveInstitutionAction.bind(null, sel?.id)}
          view={
            sel ? (
              <div className="grid grid-cols-2 gap-3">
                <Field label="Short code">{sel.shortCode}</Field>
                <Field label="Trade licence no.">{sel.tradeLicenceNo ?? "—"}</Field>
                <Field label="Address">{sel.address ?? "—"}</Field>
                <Field label="Programs run here">{ran.map((p) => p.name).join(", ") || "—"}</Field>
                <Field label="Admission numbers">
                  <span>
                    {sel.admissionNoFormat}, first number {sel.admissionNoStart}
                    {year && (
                      <span className="block text-muted-foreground">
                        {nextNo ? `Next free: ${nextNo}` : "No numbers left in this format: set a longer one."}
                      </span>
                    )}
                  </span>
                </Field>
                <Field label="Logo">
                  <Asset url={logoUrl} alt={`${sel.name} logo`} />
                </Field>
                <Field label="Letterhead">
                  <Asset url={letterheadUrl} alt={`${sel.name} letterhead`} />
                </Field>
              </div>
            ) : (
              <p className="text-sm text-neutral-500">Switch on to add the new institution.</p>
            )
          }
          fields={
            <div className="grid grid-cols-2 gap-3">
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
                <input type="file" name="logo" accept="image/png,image/jpeg,image/webp" className="text-sm" />
              </Field>
              <Field label="Letterhead (printed at the top of the admission letter)">
                <input type="file" name="letterhead" accept="image/png,image/jpeg,image/webp" className="text-sm" />
              </Field>
              <fieldset className="col-span-2 text-sm">
                <legend className="text-neutral-500">Programs run here</legend>
                {programs.map((p) => (
                  <label key={p.id} className="mr-4">
                    <input type="checkbox" name={`programs.${p.id}`} defaultChecked={ran.includes(p)} /> {p.name}
                  </label>
                ))}
              </fieldset>
            </div>
          }
        />
      </div>
      <ProgramCatalogue />
    </>
  );
}
