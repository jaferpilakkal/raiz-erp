import type { Metadata } from "next";
import { AdmissionForm } from "@/components/AdmissionForm";
import { submitPublicApplicationAction } from "@/lib/actions/applications";
import { admissionOptions } from "@/lib/db/admission-options";
import { currentYear } from "@/lib/db/applications";
import { MetaList } from "@/components/ui/meta-list";
import { formatYear } from "@/lib/format";

export const metadata: Metadata = { title: "Admission Form · Raiz" };
export const dynamic = "force-dynamic"; // reads the current academic year and the open grades

export default async function ApplyPage() {
  const [year, options] = await Promise.all([currentYear(), admissionOptions()]);
  return (
    <main className="mx-auto w-full max-w-4xl p-4 sm:p-8">
      <h1 className="mb-1 text-3xl font-semibold text-brand-deep">Admission Form {year && formatYear(year.label)}</h1>
      <div className="mb-8">
        <MetaList>
          {"Raiz Global"}
          {"Raiz Learning Centre"}
        </MetaList>
      </div>
      {year ? (
        <AdmissionForm action={submitPublicApplicationAction} options={options} />
      ) : (
        <p>Admissions are not open yet.</p>
      )}
    </main>
  );
}
