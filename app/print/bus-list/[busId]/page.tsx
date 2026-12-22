/* eslint-disable @next/next/no-img-element */
import type { CSSProperties } from "react";
import { notFound } from "next/navigation";
import { z } from "zod";
import { requireUser } from "@/lib/auth";
import { signedUrl } from "@/lib/documents/read";
import { printFit } from "@/lib/transport/print-fit";
import { formatClass, formatDate, formatPhone } from "@/lib/format";
import { printBusList } from "@/lib/workflows/transport/print";

export const metadata = { title: "Bus list" };

/** "Print list" on a bus's page (R9): for the supervisor, who has no login. A page for each trip. */
export default async function BusListPage({ params }: { params: Promise<{ busId: string }> }) {
  const { busId } = await params;
  const user = await requireUser();
  if (!z.uuid().safeParse(busId).success) notFound();
  const list = await printBusList(user, busId);
  if (!list) notFound();
  const { bus, trips, day } = list;
  const logos = await Promise.all(bus.institutions.map((i) => signedUrl("institution-assets", i.logoPath)));
  const person = (title: string, turn: (typeof bus)["driver"]["now"]) =>
    turn && `${title} ${turn.crew.fullName}, ${formatPhone(turn.crew.mobile)}. `;

  const shared = bus.institutions.length > 1;
  const UNVERIFIED = "Pin not verified";
  /** The longest text of a row: what may wrap. */
  const longest = (r: (typeof trips)[number]["rows"][number]) =>
    Math.max(r.name.length + (shared ? r.institutionName.length + 2 : 0), (r.pickupPoint?.length ?? 0) + (r.pinUnverified ? UNVERIFIED.length + 2 : 0), r.parent.name?.length ?? 0); // prettier-ignore

  return (
    <main className="mx-auto w-full max-w-4xl bg-card p-8 text-sm print:max-w-none print:p-0">
      <style>{"@page { size: A4; margin: 12mm; } @media print { body { background: var(--card); } }"}</style>
      {trips.map((t) => (
        <section
          key={t.trip}
          className="mb-10 break-after-page last:mb-0 last:break-after-auto print:[zoom:var(--fit)]"
          style={{ "--fit": printFit(t.rows.map(longest)) } as CSSProperties}
          data-testid="trip-page"
        >
          <div className="flex items-end justify-between gap-4 border-b-2 border-primary pb-2">
            <div>
              <h1 className="text-lg font-semibold text-brand-deep">
                {bus.institutions.map((i) => i.name).join(" and ")}
              </h1>
              <p className="font-semibold">
                {bus.number}, {bus.plate}
                {t.routes.length > 0 && `. ${t.routes.join(" and ")} ${t.routes.length === 1 ? "route" : "routes"}`}
                {trips.length > 1 && `, ${t.trip === 1 ? "first" : "second"} trip`}
              </p>
            </div>
            <div className="flex gap-3">
              {logos.map((src) => src && <img key={src} src={src} alt="" className="h-8 w-auto" />)}
            </div>
          </div>
          <p className="py-3">
            {person("Driver", bus.driver.now)}
            {person("Supervisor", bus.supervisor.now)}
            Printed {formatDate(day)}. {t.rows.length === 1 ? "1 student" : `${t.rows.length} students`}.
          </p>
          <table className="w-full border-collapse print:[--step-sm-lh:1.0625rem]">
            <thead>
              <tr className="border-b-2 border-primary text-left">
                <th className="pr-3 text-right">Order</th>
                <th className="pr-3">Student</th>
                <th className="pr-3">Class</th>
                <th className="pr-3">Pick-up and drop point</th>
                <th className="pr-3">Parent</th>
                <th>Mobile</th>
              </tr>
            </thead>
            <tbody>
              {t.rows.map((r) => (
                <tr key={r.placeId} className="break-inside-avoid border-b align-top">
                  <td className="py-1 print:py-0.5 pr-3 text-right tabular-nums">{r.number}</td>
                  <td className="py-1 print:py-0.5 pr-3">
                    {r.name}
                    {shared && <span className="text-xs text-muted-foreground">, {r.institutionName}</span>}
                  </td>
                  <td className="py-1 print:py-0.5 pr-3 whitespace-nowrap">
                    {formatClass(r.gradeName, r.divisionName)}
                  </td>
                  <td className="py-1 print:py-0.5 pr-3">
                    {r.pickupPoint}
                    {/* under the point where the column is narrow, beside it where there is room: a row grows no more */}
                    {r.pinUnverified && (
                      <span className="text-xs leading-none text-muted-foreground">
                        {r.pickupPoint && ", "}
                        {UNVERIFIED}
                      </span>
                    )}
                  </td>
                  <td className="py-1 print:py-0.5 pr-3">{r.parent.name}</td>
                  <td className="py-1 print:py-0.5 whitespace-nowrap">
                    {r.parent.mobile && formatPhone(r.parent.mobile)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      ))}
    </main>
  );
}
