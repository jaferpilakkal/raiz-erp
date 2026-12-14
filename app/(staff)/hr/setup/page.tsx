import { notFound } from "next/navigation";
import { BooksHeader } from "@/components/books/BooksHeader";
import { Seen } from "@/components/books/Seen";
import { LockSection } from "@/components/LockSection";
import { NameFields } from "@/components/NameFields";
import { DescriptionList } from "@/components/ui/description-list";
import { Page } from "@/components/ui/page";
import { saveHrListsAction } from "@/lib/actions/hr";
import { unlockAction } from "@/lib/actions/unlock";
import { requireUser } from "@/lib/auth";
import { authorize } from "@/lib/authz";
import { seenOf } from "@/lib/books/seen";
import { hrScope } from "@/lib/db/hr/scope";
import { hrLists, type HrListItem } from "@/lib/db/hr/staff";
import { LIST_LABEL } from "@/lib/hr/labels";

const ADD: Record<HrListItem["kind"], string> = {
  job_title: "Add job title",
  department: "Add department",
  allowance: "Add allowance",
  appraisal_teacher: "Add point for teachers",
  appraisal_other: "Add point for other staff",
};

/** H13, HR setup: the short lists HR keeps. */
export default async function HrSetupPage({
  searchParams,
}: {
  searchParams: Promise<{ institution?: string | string[] }>;
}) {
  const user = await requireUser();
  const { institution } = await searchParams;
  const scope = await hrScope(user, typeof institution === "string" ? institution : undefined);
  if (!scope) notFound();
  const { all, one } = scope;
  const lists = await hrLists(one.id);
  const kinds = Object.entries(LIST_LABEL) as [HrListItem["kind"], string][];
  return (
    <Page template="settings">
      <BooksHeader title="HR setup" all={all} one={one} />
      <LockSection
        key={one.id}
        title="Short lists"
        closed={!authorize(user, "hr.manage", { institutionId: one.id }).ok}
        onUnlock={unlockAction.bind(null, "hr", "lists", one.id)}
        onSave={saveHrListsAction.bind(null, one.id)}
        view={
          <DescriptionList
            inline
            items={kinds.map(([kind, label]) => ({
              label,
              value: lists
                .filter((l) => l.kind === kind && l.isActive)
                .map((l) => l.name)
                .join(" · "),
            }))}
          />
        }
        fields={
          <>
            <Seen value={seenOf(lists)} />
            <p className="text-sm text-muted-foreground">One already used is switched off, never deleted.</p>
            <div className="grid gap-6 lg:grid-cols-2">
              {kinds.map(([kind, label]) => (
                <div key={kind} className="grid content-start gap-2">
                  <h3 className="text-sm font-semibold">{label}</h3>
                  <NameFields
                    label={label}
                    add={ADD[kind]}
                    newName={`newName.${kind}`}
                    rows={lists.filter((l) => l.kind === kind)}
                  />
                </div>
              ))}
            </div>
          </>
        }
      />
    </Page>
  );
}
