import type { Metadata } from "next";
import { isReference } from "@/lib/applications/reference";

export const metadata: Metadata = { title: "Form received · Raiz" };

export default async function DonePage({ searchParams }: { searchParams: Promise<{ ref?: string }> }) {
  const ref = (await searchParams).ref;
  return (
    <main className="mx-auto w-full max-w-xl p-6 sm:p-10">
      <h1 className="mb-3 text-2xl font-semibold">Thank you. We have received your form.</h1>
      {isReference(ref) && (
        <p className="mb-3">
          Your reference is{" "}
          <strong data-testid="reference" className="font-mono text-lg">
            {ref}
          </strong>
          . Please keep it.
        </p>
      )}
      <p className="text-neutral-700">
        The admission office will review it and contact you. Fees are calculated by the admission office and confirmed
        on approval.
      </p>
    </main>
  );
}
