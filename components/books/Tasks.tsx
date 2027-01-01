import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { InstitutionName } from "@/components/ui/institution-name";
import { Section } from "@/components/ui/section";
import { ROW_LINK, Table } from "@/components/ui/table";
import { lookAtEntryAction } from "@/lib/actions/books";
import { today } from "@/lib/db/applications";
import { tasks } from "@/lib/db/books/dashboard";
import type { Started } from "@/lib/db/books/scope";
import { db } from "@/lib/db/client";

/** What waits for somebody in these books today; `named` says whose each is. */
export async function Tasks({ of, named }: { of: Started[]; named?: boolean }) {
  const list = await tasks(db(), of, today());
  return (
    <Section title="Tasks">
      <Table
        label="Tasks"
        testId="tasks"
        phone="list"
        rows={list}
        rowId={(t) => [t.institution, t.task, t.details, t.when, "href" in t ? t.href : t.look.entryId].join()}
        empty={<p className="px-3 py-2 text-sm text-muted-foreground">None</p>}
        columns={[
          { key: "task", header: "Task", phone: "title", cell: (t) => t.task },
          ...(named
            ? [
                {
                  key: "institution",
                  header: "Institution",
                  phone: "line" as const,
                  cell: (t: (typeof list)[number]) => <InstitutionName name={t.institution} />,
                },
              ]
            : []),
          { key: "details", header: "Details", phone: "line", cell: (t) => t.details },
          {
            key: "when",
            header: "Date",
            type: "date",
            phone: "line",
            cell: (t) =>
              (t.when || t.late) && (
                <span className="inline-flex items-center gap-2">
                  {t.when}
                  {t.late && <Badge role="danger">Late</Badge>}
                </span>
              ),
          },
          {
            key: "link",
            header: "",
            cell: (t) => {
              const shared = { className: `${ROW_LINK} whitespace-nowrap`, "aria-label": `${t.link}: ${t.task}, ${t.details}` }; // prettier-ignore
              return "look" in t ? (
                <form
                  action={lookAtEntryAction.bind(null, t.look.institutionId, t.look.entryId, t.look.month)}
                  className="contents"
                >
                  <button {...shared}>{t.link}</button>
                </form>
              ) : (
                <Link href={t.href} {...shared}>
                  {t.link}
                </Link>
              );
            },
          },
        ]}
      />
    </Section>
  );
}
