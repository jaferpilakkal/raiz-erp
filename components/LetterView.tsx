/* eslint-disable @next/next/no-img-element -- private images through 5-minute signed URLs, nothing to optimise */
import { layoutRows, splitFees, type LetterRow, type LetterSnapshot } from "@/lib/documents/letter";

export type LetterUrls = { letterhead: string | null; logo: string | null; photo: string | null };

// letter-3's frame on screen (lib/documents/pdf/frame.tsx): purple capitals over a deep rule, ruled rows, the left
// half's labels wider than the right's, amounts right-aligned under "AED". Two fields to a row only when the letter
// itself is wide (a container query, @xl = 36rem, inside its padding): beside the version box on a 1024 px screen it is about 450 px.
// Below @sm (24rem, a phone) the labels narrow too, so a value beside the photo box keeps a date or a word whole.
const Sec = ({ children }: { children: React.ReactNode }) => (
  <h3 className="mt-4 flex border-b border-brand-deep pb-0.5 text-[10px] font-semibold tracking-[0.12em] text-primary uppercase">
    {children}
  </h3>
);
const row = "flex border-b border-border py-1";
const label = "shrink-0 pr-2 text-[10px] text-muted-foreground";

// a long email breaks before its "@" rather than mid-word (wrap-anywhere only applies where no such break exists)
const atBreak = (v: string) => {
  const at = v.indexOf("@");
  return at > 0 ? (
    <>
      {v.slice(0, at)}
      <wbr />
      {v.slice(at)}
    </>
  ) : (
    v
  );
};

const Field = ({ r, right = false }: { r: LetterRow; right?: boolean }) => (
  <div className={`flex min-w-0 ${r.wide ? "@xl:col-span-2" : ""}`}>
    <span className={`${label} w-[6.75rem] @sm:w-[9.5rem] ${right ? "@xl:w-[6.75rem]" : ""}`}>{r.label}</span>
    <span className="min-w-0 wrap-anywhere">{atBreak(r.value)}</span>
  </div>
);

/** Screen 7: the letter as printed (letter-3), from its stored snapshot (the PDF renders the same snapshot). */
export function LetterView({ snap, urls }: { snap: LetterSnapshot; urls: LetterUrls }) {
  const [admission, ...rest] = snap.sections;
  const fees = splitFees(snap.fees);
  return (
    <article
      data-density="comfortable"
      className="@container rounded-lg border bg-white p-4 text-xs sm:p-8"
      data-testid="letter"
    >
      {urls.letterhead ? (
        <img
          src={urls.letterhead}
          alt={`${snap.institution.name} letterhead`}
          className="mb-3 max-h-24 w-full object-contain object-left"
        />
      ) : (
        <div className="mb-3 flex items-end justify-between gap-4 border-b-2 border-primary pb-2">
          <div>
            <div className="text-base font-semibold text-brand-deep">{snap.institution.name}</div>
            {snap.institution.address && (
              <div className="text-[10px] text-muted-foreground">{snap.institution.address}</div>
            )}
          </div>
          {urls.logo && <img src={urls.logo} alt="" className="h-11 max-w-44 object-contain object-right" />}
        </div>
      )}
      <h2 className="mb-3 text-lg font-semibold tracking-wide text-primary">{snap.title}</h2>

      <Sec>{admission.title}</Sec>
      <div className="flex gap-4">
        <div className="min-w-0 flex-1">
          {admission.rows.map((r) => (
            <div key={r.label} className={row}>
              <Field r={r} />
            </div>
          ))}
        </div>
        {urls.photo ? (
          <img src={urls.photo} alt="Photo of student" className="aspect-[4/5] w-20 shrink-0 object-cover" />
        ) : (
          <div className="grid aspect-[4/5] w-20 shrink-0 place-items-center border text-center text-[10px] text-muted-foreground">
            Photo of student
          </div>
        )}
      </div>

      {rest.map((sec) => (
        <section key={sec.title}>
          <Sec>{sec.title}</Sec>
          {layoutRows(sec.rows).map(([a, b], i) => (
            <div key={i} className={`${row} grid gap-x-4 gap-y-1 @xl:grid-cols-2`}>
              <Field r={a} />
              {b && <Field r={b} right />}
            </div>
          ))}
        </section>
      ))}

      <Sec>
        <span className="grid flex-1 gap-x-4 @xl:grid-cols-2">
          <span className="flex">
            <span className="flex-1">Fee particulars</span>AED
          </span>
          <span className="hidden justify-end @xl:flex">AED</span>
        </span>
      </Sec>
      <div className="grid gap-x-4 @xl:grid-cols-2">
        {[fees.left, fees.right].map((col, i) => (
          <div key={i}>
            {col.map((l) => (
              <div
                key={l.label}
                className={`${row} justify-between gap-2 ${l.label === "Total fee" ? "border-t border-t-foreground font-semibold text-brand-deep" : ""}`}
              >
                <span>{l.label}</span>
                <span className="tabular-nums">{l.value}</span>
              </div>
            ))}
          </div>
        ))}
      </div>
      {fees.discounts.map((d) => (
        <div key={d.label} className={row}>
          <span className="w-[6.75rem] shrink-0 pr-2 @sm:w-[9.5rem]">{d.label}</span>
          <span>{d.value}</span>
        </div>
      ))}

      <div className="mt-10 grid grid-cols-2 gap-4 text-[10px] text-muted-foreground">
        <div className="border-t border-foreground pt-1">Signature (parent)</div>
        <div className="border-t border-foreground pt-1">Signature (admission office)</div>
      </div>
    </article>
  );
}
