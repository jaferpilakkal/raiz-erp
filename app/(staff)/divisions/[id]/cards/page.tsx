import { notFound } from "next/navigation";
import { z } from "zod";
import { CardView } from "@/components/CardView";
import { PrintButton } from "@/components/PrintButton";
import { Section } from "@/components/ui/section";
import { Table } from "@/components/ui/table";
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
 * the previews are the first student's on the roll, the Print buttons print the whole division, one card per page.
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
        <div className="min-w-0">
          <Section title="ID card (student)" surface="boxed">
            {idCard && idQr ? <CardView snap={idCard} photo={photo} qr={idQr} testId="id-card" /> : none}
          </Section>
        </div>
        <div className="min-w-0">
          <Section title="OT card (parent)" surface="boxed">
            {ot && otQr ? <CardView snap={ot} photo={null} qr={otQr} testId="ot-card" /> : none}
          </Section>
        </div>

        <div className="grid min-w-0 gap-5">
          <div className="min-w-0" data-testid="card-counts">
            <Section
              title={`Division ${s.name}`}
              surface="boxed"
              hint={
                <Hint label="card updates">
                  Kept current automatically. A card generated without a photo shows a placeholder and regenerates when
                  the photo is uploaded. Changing a printed detail (name, division, parent, area) regenerates the card
                  too.
                </Hint>
              }
            >
              <Table
                label="Card counts"
                rows={[
                  { what: "ID cards", n: `${s.generated.id} generated` },
                  { what: "OT cards", n: `${s.generated.ot} generated` },
                  { what: "Photo missing", n: String(s.photoPending) },
                ]}
                rowId={(r) => r.what}
                empty={null}
                columns={[
                  { key: "what", header: "Cards", cell: (r) => r.what },
                  { key: "n", header: "Count", type: "numeric", cell: (r) => r.n },
                ]}
              />
              {s.roll.length > 0 && (
                <div className="mt-4 flex flex-wrap gap-2 border-t py-4">
                  <Tooltip content="One card per page, 85.6 × 54 mm">
                    <PrintButton href={`/api/divisions/${s.id}/cards/id`} label="Print ID cards" />
                  </Tooltip>
                  <Tooltip content="One card per page, 85.6 × 54 mm">
                    <PrintButton href={`/api/divisions/${s.id}/cards/ot`} label="Print OT cards" variant="secondary" />
                  </Tooltip>
                </div>
              )}
            </Section>
          </div>
        </div>
      </div>
    </Page>
  );
}
