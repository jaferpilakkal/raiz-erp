/* eslint-disable @next/next/no-img-element -- a private photo through a 5-minute signed URL and a data-URL QR */
import type { CardRow, CardSnapshot } from "@/lib/documents/cards";

const Value = ({ r }: { r: CardRow }) => (
  <div className="min-w-0">
    <dt className="text-[10px] text-muted-foreground">{r.label}</dt>
    <dd className="font-semibold break-words">{r.value || "–"}</dd>
  </div>
);

/**
 * A card as it prints (card-3, wireframe screen 9), from its stored snapshot; the page passes the photo and QR as URLs:
 * the band with the white mark, the ribbon, the photo, the name across, the other facts beside the QR, the footer. Long
 * values wrap as on the PDF (no clipping: the card grows past its ratio rather than hide a long name).
 */
export function CardView({
  snap,
  photo,
  qr,
  testId,
}: {
  snap: CardSnapshot;
  photo: string | null;
  qr: string;
  testId: string;
}) {
  const [first, ...rest] = snap.rows;
  const id = "photo" in snap;
  // the OT card sets class and area side by side and the parent under them, as card-3 prints it
  const facts = id ? rest : [...rest.filter((r) => r.label !== "Parent"), ...rest.filter((r) => r.label === "Parent")];
  return (
    <div
      data-density="comfortable"
      className="flex aspect-[85.6/54] w-full max-w-sm flex-col border border-border bg-white text-xs"
      data-testid={testId}
    >
      <div className="flex items-center gap-1.5 bg-brand-deep px-2.5 py-1.5 font-semibold text-white">
        <img src="/brand/mark-white.png" alt="" className="size-4" />
        {snap.header}
      </div>
      <div aria-hidden="true" className="grid h-0.5 grid-cols-2">
        <span className="bg-brand-yellow" />
        <span className="bg-brand-green" />
      </div>
      <div className="flex flex-1 gap-2.5 px-2.5 pt-2">
        {id &&
          (photo ? (
            <img src={photo} alt="Photo of student" className="aspect-[4/5] w-[29%] self-start object-cover" />
          ) : (
            <div className="flex aspect-[4/5] w-[29%] items-center justify-center self-start border text-muted-foreground">
              Photo
            </div>
          ))}
        <dl className="flex min-w-0 flex-1 flex-col">
          <div>
            <dt className="text-[10px] text-muted-foreground">{first.label}</dt>
            <dd className="text-sm leading-tight font-semibold break-words text-brand-deep">{first.value}</dd>
          </div>
          <div className="mt-1 flex items-end gap-2">
            <div className={`grid min-w-0 flex-1 gap-1 ${id ? "" : "grid-cols-2"}`}>
              {facts.map((r) => (
                <div key={r.label} className={!id && r.label === "Parent" ? "col-span-2" : ""}>
                  <Value r={r} />
                </div>
              ))}
            </div>
            <img src={qr} alt={`QR code: ${snap.qr.split("\n").slice(0, 2).join(", ")}`} className="w-[22%] shrink-0" />
          </div>
        </dl>
      </div>
      <div className="px-2.5 pt-1 pb-1.5 text-[10px] text-muted-foreground">{snap.footer}</div>
    </div>
  );
}
