/* eslint-disable @next/next/no-img-element -- a private photo through a 5-minute signed URL and a data-URL QR */
import type { CardSnapshot } from "@/lib/documents/cards";

/**
 * A card as it prints (wireframe screen 9), from its stored snapshot; the page passes the photo and QR as URLs. Long values
 * wrap as on the PDF (no clipping: the card grows past its ratio rather than hide a long name).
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
  return (
    <div
      className="flex aspect-[85.6/54] w-full max-w-sm flex-col rounded-lg border border-dashed border-input bg-white text-xs"
      data-testid={testId}
    >
      {/* as card-2 prints it: the deep-purple band with the root mark, then the yellow and green rule */}
      <div className="flex items-center gap-1.5 rounded-t-lg bg-brand-deep px-2 py-1 font-semibold text-white">
        <img src="/icon.png" alt="" className="size-4" />
        {snap.header}
      </div>
      <div aria-hidden="true" className="grid h-0.5 grid-cols-2">
        <span className="bg-brand-yellow" />
        <span className="bg-brand-green" />
      </div>
      <div className="flex flex-1 items-center gap-2 px-2 py-1">
        {"photo" in snap &&
          (photo ? (
            <img src={photo} alt="Photo of student" className="aspect-[22/27] w-1/4 object-cover" />
          ) : (
            <div className="flex aspect-[22/27] w-1/4 items-center justify-center border border-dashed text-muted-foreground">
              Photo
            </div>
          ))}
        <dl className="min-w-0 flex-1">
          {snap.rows.map((r) => (
            <div key={r.label}>
              <dt className="text-[10px] text-muted-foreground">{r.label}</dt>
              <dd className="font-semibold break-words text-brand-deep">{r.value}</dd>
            </div>
          ))}
        </dl>
        <img src={qr} alt={`QR code: ${snap.qr}`} className="w-1/4" />
      </div>
      <div className="border-t py-0.5 text-center text-[10px] text-muted-foreground">{snap.footer}</div>
    </div>
  );
}
