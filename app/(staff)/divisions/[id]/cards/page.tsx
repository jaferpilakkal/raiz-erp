import { notFound } from "next/navigation";
import { z } from "zod";
import { Card, cardTable } from "@/components/Card";
import { CardView } from "@/components/CardView";
import { PrintButton } from "@/components/PrintButton";
import { Hint } from "@/components/ui/help";
import { Tooltip } from "@/components/ui/tooltip";
import { MetaList } from "@/components/ui/meta-list";
import { Page } from "@/components/ui/page";
import { PageHeader } from "@/components/ui/page-header";
import { EmptyState } from "@/components/ui/empty-state";
import { requireUser } from "@/lib/auth";
import { authorize } from "@/lib/authz";
import { cardsScreen } from "@/lib/db/divisions";
import { qrPng, type CardSnapshot } from "@/lib/documents/cards";
import { signedUrl } from "@/lib/documents/read";
import { formatGrade, formatYear } from "@/lib/format";

const none = <EmptyState>No students allocated yet.</EmptyState>;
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
    <Page template="record" className="grid gap-5">
      <PageHeader
        title="ID card & OT card"
        breadcrumb={[{ label: "Divisions", href: back }, { label: `Division ${s.name}` }]}
        meta={
          <MetaList>
            {s.institution}
            {formatYear(s.year, { ay: true })}
            {formatGrade(s.grade)}
          </MetaList>
        }
      />

      <div className="grid items-start gap-5 lg:grid-cols-3">
        <Card title="ID card (student)">
          {idCard && idQr ? <CardView snap={idCard} photo={photo} qr={idQr} testId="id-card" /> : none}
        </Card>
        <Card title="OT card (parent)">
          {ot && otQr ? <CardView snap={ot} photo={null} qr={otQr} testId="ot-card" /> : none}
        </Card>

        <div className="grid min-w-0 gap-5">
          <Card
            title={
              <span className="flex items-center gap-2">
                Division {s.name}
                <Hint label="card updates">
                  Kept current automatically. A card generated without a photo shows a placeholder and regenerates when
                  the photo is uploaded. Changing a printed detail (name, division, parent, area) regenerates the card
                  too.
                </Hint>
              </span>
            }
            testId="card-counts"
            className="text-sm"
          >
            <table className={`${cardTable} [&_tr:hover]:bg-transparent`}>
              <tbody>
                <tr className="border-t first:border-t-0">
                  <td>ID cards</td>
                  <td className="text-right">{s.generated.id} generated</td>
                </tr>
                <tr className="border-t">
                  <td>OT cards</td>
                  <td className="text-right">{s.generated.ot} generated</td>
                </tr>
                <tr className="border-t">
                  <td>Photo pending</td>
                  <td className="text-right">{s.photoPending}</td>
                </tr>
              </tbody>
            </table>
            {s.roll.length > 0 && (
              <div className="mt-4 flex flex-wrap gap-2 border-t pt-4">
                <Tooltip content="A4, 8 per sheet">
                  <span className="inline-flex">
                    <PrintButton href={`/api/divisions/${s.id}/cards/id`} label="Print ID cards" />
                  </span>
                </Tooltip>
                <Tooltip content="A4, 8 per sheet">
                  <span className="inline-flex">
                    <PrintButton href={`/api/divisions/${s.id}/cards/ot`} label="Print OT cards" variant="secondary" />
                  </span>
                </Tooltip>
              </div>
            )}
          </Card>
        </div>
      </div>
    </Page>
  );
}
