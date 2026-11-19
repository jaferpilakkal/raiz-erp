import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { CardView } from "@/components/CardView";
import { LinkPending } from "@/components/LinkPending";
import { PrintButton } from "@/components/PrintButton";
import { requireUser } from "@/lib/auth";
import { authorize } from "@/lib/authz";
import { cardsScreen } from "@/lib/db/divisions";
import { qrPng, type CardSnapshot } from "@/lib/documents/cards";
import { signedUrl } from "@/lib/documents/read";

const btn = "rounded-lg border border-input bg-card px-3 py-1.5 font-medium hover:bg-muted text-sm";
const tag = (tone: "g" | "y", text: string) => (
  <span
    className={`rounded px-2 py-0.5 text-xs ${tone === "g" ? "bg-green-100 text-green-900" : "bg-yellow-100 text-yellow-900"}`}
  >
    {text}
  </span>
);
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
    <section className="grid gap-4">
      <div>
        <h1 className="text-xl font-semibold">ID card &amp; OT card</h1>
        <p className="text-sm text-neutral-600">
          {s.institution} · AY {s.year.replace("-", "–")} · {s.grade} ·{" "}
          <Link prefetch={false} href={back} className="underline">
            Division {s.name}
            <LinkPending />
          </Link>
        </p>
      </div>

      <div className="grid items-start gap-4 lg:grid-cols-3">
        <section className="min-w-0 rounded-xl border bg-card p-4">
          <h2 className="mb-3 flex justify-between font-medium">
            ID card <span className="text-sm font-normal text-neutral-500">student</span>
          </h2>
          {idCard && idQr ? (
            <CardView snap={idCard} photo={photo} qr={idQr} testId="id-card" />
          ) : (
            <p className="text-sm text-neutral-600">No students allocated yet.</p>
          )}
        </section>
        <section className="min-w-0 rounded-xl border bg-card p-4">
          <h2 className="mb-3 flex justify-between font-medium">
            OT card <span className="text-sm font-normal text-neutral-500">parent</span>
          </h2>
          {ot && otQr ? (
            <CardView snap={ot} photo={null} qr={otQr} testId="ot-card" />
          ) : (
            <p className="text-sm text-neutral-600">No students allocated yet.</p>
          )}
        </section>

        <div className="grid min-w-0 gap-4">
          <section className="rounded-xl border bg-card p-4 text-sm" data-testid="card-counts">
            <h2 className="mb-3 font-medium">Division {s.name}</h2>
            <table className="w-full">
              <tbody>
                <tr>
                  <td>ID cards</td>
                  <td>{tag("g", `${s.generated.id} generated`)}</td>
                </tr>
                <tr>
                  <td>OT cards</td>
                  <td>{tag("g", `${s.generated.ot} generated`)}</td>
                </tr>
                <tr>
                  <td>Photo pending</td>
                  <td>{tag("y", String(s.photoPending))}</td>
                </tr>
              </tbody>
            </table>
            <p className="mt-3 text-xs text-neutral-500">Print layout</p>
            <p>A4 · 8 per sheet</p>
            {s.roll.length > 0 && (
              <div className="mt-3 flex flex-wrap gap-2">
                <PrintButton
                  href={`/api/divisions/${s.id}/cards/id`}
                  label="Print ID cards"
                  className="rounded-lg bg-primary px-3 py-1.5 font-medium hover:bg-primary/90 text-sm text-white"
                />
                <PrintButton href={`/api/divisions/${s.id}/cards/ot`} label="Print OT cards" className={btn} />
              </div>
            )}
          </section>
          <p className="rounded bg-neutral-50 p-2 text-xs text-neutral-700">
            <b>⚙ Kept current automatically.</b> A card generated without a photo shows a placeholder and regenerates
            when the photo is uploaded. Changing a printed detail (name, division, parent, area) regenerates the card
            too.
          </p>
        </div>
      </div>
    </section>
  );
}
