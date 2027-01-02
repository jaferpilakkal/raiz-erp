import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { formatDate } from "@/lib/format";
import { transportListParams } from "@/lib/validators/transport";
import { printTransportStudents } from "@/lib/workflows/transport/export";

export const metadata = { title: "Transport students" };

/** "Print" on Students (R2): the list as its filters show it. */
export default async function TransportStudentsPrint({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const user = await requireUser();
  const parsed = transportListParams.safeParse(await searchParams);
  if (!parsed.success) notFound();
  const list = await printTransportStudents(user, parsed.data.institutionId, parsed.data.filter);
  if (!list) notFound();
  const { title, filters, columns, rows, day } = list;
  return (
    <main className="mx-auto w-full max-w-4xl bg-card p-8 text-sm print:max-w-none print:p-0">
      <style>{"@page { size: A4 landscape; margin: 12mm; } @media print { body { background: var(--card); } }"}</style>
      <div className="border-b-2 border-primary pb-2">
        <h1 className="text-lg font-semibold text-brand-deep">{title}</h1>
        <p className="font-semibold">{filters.join(", ")}</p>
      </div>
      <p className="py-3">
        Printed {formatDate(day)}. {rows.length === 1 ? "1 student" : `${rows.length} students`}.
      </p>
      <table className="w-full border-collapse">
        <thead>
          <tr className="border-b-2 border-primary text-left">
            {columns.map((c) => (
              <th key={c} className="pr-3">
                {c}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r[0]} className="break-inside-avoid border-b align-top">
              {r.map((v, i) => (
                <td key={columns[i]} className="py-1 pr-3 print:py-0.5">
                  {v}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </main>
  );
}
