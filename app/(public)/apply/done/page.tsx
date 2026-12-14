import type { Metadata } from "next";
import { ForgetDraft } from "@/components/ParentForm";
import { ParentHeader } from "@/components/ParentHeader";
import { isReference } from "@/lib/applications/reference";

export const metadata: Metadata = { title: "Form received | Raiz" };

export default async function DonePage({ searchParams }: { searchParams: Promise<{ ref?: string }> }) {
  const ref = (await searchParams).ref;
  return (
    <>
      <ParentHeader>
        <h1 className="text-2xl font-semibold tracking-tight text-brand-yellow md:text-4xl">Thank you.</h1>
        <p className="max-md:max-w-36">We have received your form.</p>
      </ParentHeader>
      <main className="mx-auto grid w-full max-w-5xl gap-8 px-4 py-10 sm:px-6">
        {isReference(ref) && (
          <div className="grid justify-items-start gap-2">
            <ForgetDraft reference={ref} />
            <p>Your reference. Please keep it.</p>
            <strong
              data-testid="reference"
              className="rounded-lg bg-brand-yellow px-4 py-2 text-2xl font-semibold text-brand-deep tabular-nums"
            >
              {ref}
            </strong>
          </div>
        )}
        <p className="max-w-prose text-muted-foreground">
          The admission office will review it and contact you. Fees are calculated by the admission office and confirmed
          on approval.
        </p>
      </main>
    </>
  );
}
