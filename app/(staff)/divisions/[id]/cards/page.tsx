import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { Card, cardTable } from "@/components/Card";
import { CardView } from "@/components/CardView";
import { LinkPending } from "@/components/LinkPending";
import { PrintButton } from "@/components/PrintButton";
import { chip } from "@/components/StatusBadge";
import { buttonVariants } from "@/components/ui/button";
import { requireUser } from "@/lib/auth";
import { authorize } from "@/lib/authz";
import { cardsScreen } from "@/lib/db/divisions";
import { qrPng, type CardSnapshot } from "@/lib/documents/cards";
import { signedUrl } from "@/lib/documents/read";
import { formatGrade, formatYear } from "@/lib/format";

const tag = (tone: "g" | "y", text: string) => <span className={chip(tone === "g" ? "ok" : "parent")}>{text}</span>;
const none = <p className="text-sm text-muted-foreground">No students allocated yet.</p>;
const qrUrl = async (snap: CardSnapshot) => `data:image/png;base64,${(await qrPng(snap.qr)).toString("base64")}`;

/**
 * Screen 9 (step 3): a division's ID and OT cards. Allocation generated them (there is no generate button, only print);
 * the previews are the first student's on the roll, the Print buttons print the whole division, 8 per A4 sheet.
 */
export default async function CardsPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await requireUser();
  if (!z.uuid().safeParse(id).success) notFound();
  const s = await cardsScreen(id);
  // unknown and out-of-scope divisions get the same 404
  if (!s || !authorize(user, "division.manage", { institutionId: s.institutionId }).ok) notFound();
  const { id: idCard, ot } = s.preview;
  const [photo, idQr, otQr] = await Promise.all([
    signedUrl("photos", idCard?.photo ?? null),
    idCard ? qrUrl(idCard) : null,
    ot ? qrUrl(ot) : null,
  ]);
  const back = `/divisions?${new URLSearchParams({ institution: s.institutionId, grade: s.gradeId, division: s.id })}`;

  return (
    <section className="grid gap-5">
      <div>
        <h1 className="text-2xl font-semibold sm:text-[1.625rem]">ID card &amp; OT card</h1>
        <p className="text-muted-foreground">
          {s.institution} · {formatYear(s.year, { ay: true })} · {formatGrade(s.grade)} ·{" "}
          <Link
            prefetch={false}
            href={back}
            className="font-medium text-primary underline underline-offset-4 hover:no-underline"
          >
            Division {s.name}
            <LinkPending />
          </Link>
        </p>
      </div>

      <div className="grid items-start gap-5 lg:grid-cols-3">
        <Card
          title={
            <span className="flex justify-between">
              ID card <span className="text-sm font-normal text-muted-foreground">student</span>
            </span>
          }
        >
          {idCard && idQr ? <CardView snap={idCard} photo={photo} qr={idQr} testId="id-card" /> : none}
        </Card>
        <Card
          title={
            <span className="flex justify-between">
              OT card <span className="text-sm font-normal text-muted-foreground">parent</span>
            </span>
          }
        >
          {ot && otQr ? <CardView snap={ot} photo={null} qr={otQr} testId="ot-card" /> : none}
        </Card>

        <div className="grid min-w-0 gap-5">
          <Card title={`Division ${s.name}`} testId="card-counts" className="text-sm">
            <table className={`${cardTable} [&_tr:hover]:bg-transparent`}>
              <tbody>
                <tr className="border-t first:border-t-0">
                  <td>ID cards</td>
                  <td className="text-right">{tag("g", `${s.generated.id} generated`)}</td>
                </tr>
                <tr className="border-t">
                  <td>OT cards</td>
                  <td className="text-right">{tag("g", `${s.generated.ot} generated`)}</td>
                </tr>
                <tr className="border-t">
                  <td>Photo pending</td>
                  <td className="text-right">{tag("y", String(s.photoPending))}</td>
                </tr>
              </tbody>
            </table>
            <p className="mt-4 text-xs text-muted-foreground">Print layout</p>
            <p className="font-medium">A4 · 8 per sheet</p>
            {s.roll.length > 0 && (
              <div className="mt-4 flex flex-wrap gap-2 border-t pt-4">
                <PrintButton
                  href={`/api/divisions/${s.id}/cards/id`}
                  label="Print ID cards"
                  className={buttonVariants()}
                />
                <PrintButton
                  href={`/api/divisions/${s.id}/cards/ot`}
                  label="Print OT cards"
                  className={buttonVariants({ variant: "outline" })}
                />
              </div>
            )}
          </Card>
          <p className="rounded-xl border border-dashed border-primary/40 bg-status-office-soft/50 p-4 text-xs text-status-office">
            <b>⚙ Kept current automatically.</b> A card generated without a photo shows a placeholder and regenerates
            when the photo is uploaded. Changing a printed detail (name, division, parent, area) regenerates the card
            too.
          </p>
        </div>
      </div>
    </section>
  );
}
