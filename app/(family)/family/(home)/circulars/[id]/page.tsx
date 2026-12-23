import { Download } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { CircularOpened } from "@/components/family/CircularOpened";
import { PARENT_LINK } from "@/components/family/parts";
import { SENDER } from "@/components/teachers/circulars";
import { buttonVariants } from "@/components/ui/button";
import { requireFamily } from "@/lib/auth/family";
import { familyCirculars } from "@/lib/db/family/reads";
import { formatDate } from "@/lib/format";

export const metadata: Metadata = { title: "Circular | Raiz" };

/** P8: one circular. One the family may not read, withdrawn or for another grade, is not found. */
export default async function CircularPage({ params }: { params: Promise<{ id: string }> }) {
  const [{ id }, family] = await Promise.all([params, requireFamily()]);
  const c = (await familyCirculars(family)).find((x) => x.id === id);
  if (!c) notFound();

  return (
    <>
      <Link href="/family/circulars" className={`justify-self-start ${PARENT_LINK}`}>
        All circulars
      </Link>
      <header className="grid gap-1">
        <h1 className="text-2xl font-semibold text-brand-deep">{c.title}</h1>
        <p className="text-sm text-muted-foreground">
          {SENDER[c.sender]}, {formatDate(c.postedOn)}. For {c.for}
        </p>
      </header>
      <p className="wrap-break-word whitespace-pre-line">{c.text}</p>
      {c.link && (
        <a href={c.link} target="_blank" rel="noreferrer" className={`break-all ${PARENT_LINK}`}>
          {c.link}
        </a>
      )}
      {c.fileName && (
        <a
          href={`/api/family/files/circular/${c.id}`}
          target="_blank"
          rel="noreferrer"
          className={`justify-self-start break-all ${buttonVariants({ variant: "secondary", size: "lg" })}`}
        >
          <Download aria-hidden="true" />
          {c.fileName}
        </a>
      )}
      <CircularOpened id={c.id} />
    </>
  );
}
