import type { Metadata } from "next";
import { ParentForm } from "@/components/ParentForm";
import { ParentHeader } from "@/components/ParentHeader";
import { submitPublicApplicationAction } from "@/lib/actions/applications";
import { admissionOptions } from "@/lib/db/admission-options";
import { formatYear } from "@/lib/format";

export const metadata: Metadata = { title: "Admission Form | Raiz" };
export const dynamic = "force-dynamic"; // reads the years and grades open for admission

export default async function ApplyPage() {
  const options = await admissionOptions();
  const open = [...new Set(options.institutions.flatMap((i) => i.years))];
  return (
    <>
      <ParentHeader>
        <h1 className="text-2xl tracking-tight md:text-4xl">
          Admission form {/* with two years open the form asks which */}
          {open.length === 1 && (
            <strong className="font-semibold whitespace-nowrap text-brand-yellow max-md:block">
              {formatYear(open[0]!)}
            </strong>
          )}
        </h1>
        <p className="text-sm max-md:hidden">
          {new Intl.ListFormat("en").format(options.institutions.map((i) => i.name))}
        </p>
      </ParentHeader>
      <main className="mx-auto w-full max-w-5xl px-4 pb-16 sm:px-6">
        {open.length ? (
          <ParentForm action={submitPublicApplicationAction} options={options} />
        ) : (
          <p className="py-10">The admission form is closed.</p>
        )}
      </main>
    </>
  );
}
