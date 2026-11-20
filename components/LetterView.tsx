/* eslint-disable @next/next/no-img-element -- private images through 5-minute signed URLs, nothing to optimise */
import { layoutRows, splitFees, type LetterRow, type LetterSnapshot } from "@/lib/documents/letter";

export type LetterUrls = { letterhead: string | null; logo: string | null; photo: string | null };

const Pair = ({ r, strong = false }: { r: LetterRow; strong?: boolean }) => (
  <>
    <span className={`text-[11px] ${strong ? "font-semibold text-primary" : "text-muted-foreground"}`}>{r.label}</span>
    <span
      className={`min-h-4 border-b border-dotted border-neutral-300 ${strong ? "font-semibold text-primary" : ""} ${r.wide ? "sm:col-span-3" : ""}`}
    >
      {r.value}
    </span>
  </>
);
const grid = "grid grid-cols-[8rem_1fr] items-center gap-x-2 gap-y-1 py-0.5 sm:grid-cols-[9rem_1fr_8rem_1fr]";
const Sec = ({ title }: { title: string }) => (
  <h3 className="mt-4 mb-1 border-b border-brand-green pb-0.5 text-[10px] font-semibold tracking-widest text-brand-deep uppercase">
    {title}
  </h3>
);

/** Screen 7: the letter as printed, from its stored snapshot (the PDF renders the same snapshot). */
export function LetterView({ snap, urls }: { snap: LetterSnapshot; urls: LetterUrls }) {
  const [admission, ...rest] = snap.sections;
  const fees = splitFees(snap.fees);
  return (
    <article className="rounded-xl border bg-white p-4 text-xs shadow-sm sm:p-6" data-testid="letter">
      {urls.letterhead ? (
        <img
          src={urls.letterhead}
          alt={`${snap.institution.name} letterhead`}
          className="mb-2 max-h-24 w-full object-contain"
        />
      ) : (
        <div className="mb-2 flex items-center gap-3">
          {urls.logo && <img src={urls.logo} alt="" className="h-11 w-11 object-contain" />}
          <div>
            <div className="text-base font-semibold text-brand-deep">{snap.institution.name}</div>
            {snap.institution.address && <div className="text-muted-foreground">{snap.institution.address}</div>}
          </div>
        </div>
      )}
      <h2 className="my-2 text-center text-sm font-semibold tracking-wider text-primary">{snap.title}</h2>

      <Sec title={admission.title} />
      <div className="flex gap-3">
        <div className="grid flex-1 grid-cols-[8rem_1fr] items-center gap-x-2 gap-y-1 sm:grid-cols-[9rem_1fr]">
          {admission.rows.map((r) => (
            <Pair key={r.label} r={r} />
          ))}
        </div>
        {urls.photo ? (
          <img src={urls.photo} alt="Photo of student" className="h-24 w-20 shrink-0 border object-cover" />
        ) : (
          <div className="grid h-24 w-20 shrink-0 place-items-center border border-dashed text-center text-[10px] text-muted-foreground">
            Photo of student
          </div>
        )}
      </div>

      {rest.map((sec) => (
        <section key={sec.title}>
          <Sec title={sec.title} />
          {layoutRows(sec.rows).map((line, i) => (
            <div key={i} className={grid}>
              {line.map((r) => (
                <Pair key={r.label} r={r} />
              ))}
            </div>
          ))}
        </section>
      ))}

      <Sec title="Fee particulars" />
      <div className="grid items-start gap-x-2 sm:grid-cols-2">
        <div className="grid grid-cols-[8rem_1fr] items-center gap-x-2 gap-y-1 sm:grid-cols-[9rem_1fr]">
          {fees.left.map((r) => (
            <Pair key={r.label} r={r} />
          ))}
        </div>
        <div className="grid grid-cols-[8rem_1fr] items-center gap-x-2 gap-y-1">
          {fees.right.map((r) => (
            <Pair key={r.label} r={r} strong={r.label === "Total fee"} />
          ))}
        </div>
      </div>
      {fees.discounts.length > 0 && (
        <div className="mt-1 grid grid-cols-[8rem_1fr] items-center gap-x-2 gap-y-1 sm:grid-cols-[9rem_1fr]">
          {fees.discounts.map((r) => (
            <Pair key={r.label} r={r} />
          ))}
        </div>
      )}

      <div className="mt-8 grid grid-cols-2 gap-8 text-[11px] text-muted-foreground">
        <div className="border-t border-foreground pt-1">Signature (parent)</div>
        <div className="border-t border-foreground pt-1">Signature (admission office)</div>
      </div>
    </article>
  );
}
