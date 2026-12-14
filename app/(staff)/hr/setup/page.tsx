import { notFound } from "next/navigation";
import { ActionForm } from "@/components/ActionForm";
import { BooksHeader } from "@/components/books/BooksHeader";
import { Seen } from "@/components/books/Seen";
import { LockSection } from "@/components/LockSection";
import { NameFields } from "@/components/NameFields";
import { Checkbox } from "@/components/ui/checkbox";
import { DescriptionList } from "@/components/ui/description-list";
import { Page } from "@/components/ui/page";
import { Section } from "@/components/ui/section";
import { Select } from "@/components/ui/select";
import { Table } from "@/components/ui/table";
import { confirmJoinAction, saveHrListsAction } from "@/lib/actions/hr";
import { unlockAction } from "@/lib/actions/unlock";
import { requireUser } from "@/lib/auth";
import { authorize } from "@/lib/authz";
import { seenOf } from "@/lib/books/seen";
import { hrScope } from "@/lib/db/hr/scope";
import { hrLists, type HrListItem } from "@/lib/db/hr/staff";
import { hrStarted, joinList } from "@/lib/db/hr/start";
import { proposed } from "@/lib/hr/join";
import { LIST_LABEL } from "@/lib/hr/labels";

const ADD: Record<HrListItem["kind"], string> = {
  job_title: "Add job title",
  department: "Add department",
  allowance: "Add allowance",
  appraisal_teacher: "Add point for teachers",
  appraisal_other: "Add point for other staff",
};

/** H13, HR setup: the short lists HR keeps, and what is done once when HR starts. */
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
  const once = user.superAdmin && !(await hrStarted()) && (await joinList());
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
      {once && <Once list={once} />}
    </Page>
  );
}

/** "Once, when HR starts": each login and class teacher's name of today with the staff record it is, checked once. */
function Once({ list: { logins, names, records } }: { list: Awaited<ReturnType<typeof joinList>> }) {
  const free = records.filter((r) => !r.userId);
  const rows = [
    ...logins.map((l) => ({
      key: `login.${l.userId}`,
      who: `${l.email ?? l.name} · ${l.roles}`,
      to: proposed(l, free),
      among: free,
      nobody: "Nobody: this login ends",
    })),
    ...names.map((n) => {
      const among = records.filter((r) => r.institutionId === n.institutionId);
      return {
        key: `name.${n.id}`,
        who: [`Class teacher “${n.name}”`, n.divisions].filter(Boolean).join(" · "),
        to: proposed(n, among),
        among,
        nobody: "Nobody: take the name off",
      };
    }),
  ];
  return (
    <Section title="Once, when HR starts">
      <ActionForm action={confirmJoinAction} submit="Join them" primary keeps>
        <p className="w-full text-sm text-muted-foreground">
          Each login that exists today, in both institutions, is joined to its staff record. Add the staff first, then
          check this list once. After it, every new login starts from a staff record.
        </p>
        <div className="w-full">
          <Table
            label="Logins today"
            testId="join"
            rows={rows}
            rowId={(r) => r.key}
            empty="No logins or class teachers to join."
            columns={[
              { key: "who", header: "Login today", cell: (r) => r.who },
              {
                key: "record",
                header: "Staff record",
                cell: (r) => (
                  <Select
                    name={`${r.key}.to`}
                    defaultValue={r.to ?? ""}
                    aria-label={`Staff record of ${r.who}`}
                    required
                  >
                    <option value="">Choose</option>
                    {r.among.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}, {s.institution}
                      </option>
                    ))}
                    <option value="none">{r.nobody}</option>
                  </Select>
                ),
              },
              {
                key: "ok",
                header: "Checked",
                cell: (r) => <Checkbox name={`${r.key}.ok`} value="on" aria-label={`${r.who} is checked`} required />,
              },
            ]}
          />
        </div>
      </ActionForm>
    </Section>
  );
}
