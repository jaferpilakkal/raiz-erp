import { and, asc, eq } from "drizzle-orm";
import { LockSection } from "@/components/LockSection";
import { EmptyState } from "@/components/ui/empty-state";
import { Input } from "@/components/ui/input";
import { Table } from "@/components/ui/table";
import { saveAreasAction } from "@/lib/actions/masters";
import { unlockAction } from "@/lib/actions/unlock";
import { db } from "@/lib/db/client";
import { area } from "@/lib/db/schema";

/** An institution's own transport areas (screen 10, ADR-048). One is added with its price, in Fees (screen 11). */
export async function AreasSection({ institution }: { institution: { id: string; name: string } }) {
  const areas = await db()
    .select({ id: area.id, name: area.name })
    .from(area)
    .where(and(eq(area.institutionId, institution.id), eq(area.isActive, true)))
    .orderBy(asc(area.name));
  const title = `Transport areas · ${institution.name}`;
  return (
    <LockSection
      title={title}
      closed={!areas.length}
      onUnlock={unlockAction.bind(null, "masters", "areas", institution.id)}
      onSave={saveAreasAction.bind(null, institution.id)}
      view={
        areas.length ? (
          <div className="text-sm">
            <p className="mb-1 font-semibold">Areas ({areas.length})</p>
            <p>{areas.map((a) => a.name).join(" · ")}</p>
          </div>
        ) : (
          <EmptyState>No transport areas yet. Add one with its price in Fees.</EmptyState>
        )
      }
      fields={
        <Table
          label={title}
          rows={areas}
          rowId={(a) => a.id}
          empty={null}
          columns={[
            {
              key: "area",
              header: "Area",
              cell: (a) => <Input name={`name.${a.id}`} defaultValue={a.name} aria-label="Area" required />,
            },
          ]}
        />
      }
    />
  );
}
