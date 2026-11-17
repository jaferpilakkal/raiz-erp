import { notFound } from "next/navigation";
import { z } from "zod";
import { requireUser } from "@/lib/auth";
import { authorize } from "@/lib/authz";
import { classList } from "@/lib/db/divisions";

export const metadata = { title: "Class list" };

/** Screen 8's "Print class list": a plain page the print frame loads (an HTML list is enough, roadmap M7). */
export default async function ClassListPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await requireUser();
  if (!z.uuid().safeParse(id).success) notFound();
  const list = await classList(id);
  // unknown and out-of-scope divisions get the same 404
  if (!list || !authorize(user, "division.manage", { institutionId: list.institutionId }).ok) notFound();
  return (
    <main className="mx-auto w-full max-w-2xl p-8 text-sm" data-testid="class-list">
      <h1 className="text-lg font-semibold">{list.institution}</h1>
      <p>
        AY {list.year.replace("-", "–")} · {list.grade} · Division {list.name}
      </p>
      <p className="mb-4">Class teacher: {list.teacher ?? "Not assigned"}</p>
      <table className="w-full border-collapse">
        <thead>
          <tr className="border-b text-left">
            <th className="p-1">Roll</th>
            <th className="p-1">Adm. no.</th>
            <th className="p-1">Student</th>
          </tr>
        </thead>
        <tbody>
          {list.roll.map((r) => (
            <tr key={r.enrolmentId} className="border-b">
              <td className="p-1 tabular-nums">{r.roll}</td>
              <td className="p-1">{r.admissionNo}</td>
              <td className="p-1">{r.name}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="mt-4 text-xs text-neutral-600">{list.roll.length} students</p>
    </main>
  );
}
