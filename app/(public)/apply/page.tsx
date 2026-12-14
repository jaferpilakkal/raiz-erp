import type { Metadata } from "next";
import { ParentForm } from "@/components/ParentForm";
import { ParentHeader } from "@/components/ParentHeader";
import { submitPublicApplicationAction } from "@/lib/actions/applications";
import { admissionOptions } from "@/lib/db/admission-options";
import { currentYear } from "@/lib/db/applications";
import { formatYear } from "@/lib/format";

export const metadata: Metadata = { title: "Admission Form | Raiz" };
export const dynamic = "force-dynamic"; // reads the current academic year and the open grades

export default async function ApplyPage() {
  const [year, options] = await Promise.all([currentYear(), admissionOptions()]);
  return (
    <>
      <ParentHeader>
        <h1 className="text-2xl tracking-tight md:text-4xl">
          Admission form{" "}
          {year && (
            <strong className="font-semibold whitespace-nowrap text-brand-yellow max-md:block">
              {formatYear(year.label)}
            </strong>
          )}
        </h1>
        <p className="text-sm max-md:hidden">Raiz Global and Raiz Learning Centre</p>
      </ParentHeader>
      <main className="mx-auto w-full max-w-5xl px-4 pb-16 sm:px-6">
        {year ? (
          <ParentForm action={submitPublicApplicationAction} options={options} />
        ) : (
          <p className="py-10">Admissions are not open yet.</p>
        )}
      </main>
    </>
  );
}
