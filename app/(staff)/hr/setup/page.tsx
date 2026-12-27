import { notFound } from "next/navigation";
import { ActionForm } from "@/components/ActionForm";
import { BooksHeader } from "@/components/books/BooksHeader";
import { Seen } from "@/components/books/Seen";
import { HolidayFields } from "@/components/hr/HolidayFields";
import { LockSection } from "@/components/LockSection";
import { NameFields } from "@/components/NameFields";
import { Checkbox } from "@/components/ui/checkbox";
import { DateText } from "@/components/ui/date-text";
import { DescriptionList } from "@/components/ui/description-list";
import { Field } from "@/components/ui/field";
import { Page } from "@/components/ui/page";
import { Section } from "@/components/ui/section";
import { Select } from "@/components/ui/select";
import { Table } from "@/components/ui/table";
import { confirmJoinAction, linkLoginsAction, saveHolidaysAction, saveHrListsAction } from "@/lib/actions/hr";
import { unlockAction } from "@/lib/actions/unlock";
import { requireUser } from "@/lib/auth";
import { authorize } from "@/lib/authz";
import { seenOf, stamp } from "@/lib/books/seen";
import { today } from "@/lib/db/applications";
import { holidaysOf } from "@/lib/db/hr/leave";
import { hrScope } from "@/lib/db/hr/scope";
import { hrLists, type HrListItem } from "@/lib/db/hr/staff";
import { hrStarted, joinList } from "@/lib/db/hr/start";
import { hrYears } from "@/lib/db/hr/years";
import { formatMonth, formatYear } from "@/lib/format";
import { proposed } from "@/lib/hr/join";
import { LIST_LABEL } from "@/lib/hr/labels";

const ADD: Record<HrListItem["kind"], string> = {
  job_title: "Add job title",
  department: "Add department",
  allowance: "Add allowance",
  appraisal_teacher: "Add point for teachers",
  appraisal_other: "Add point for other staff",
};

/** H13, HR setup: the holidays of the year, the short lists HR keeps, and what is done once when HR starts. */
export default async function HrSetupPage({
  searchParams,
}: {
  searchParams: Promise<{ institution?: string | string[]; year?: string | string[] }>;
}) {
  const user = await requireUser();
  const { institution, year: asked } = await searchParams;
  const scope = await hrScope(user, typeof institution === "string" ? institution : undefined);
  if (!scope) notFound();
  const { all, one } = scope;
  const { years, now } = await hrYears(one.id, today());
  const year = years.find((y) => y.id === asked) ?? now;
  const [lists, holidays] = await Promise.all([hrLists(one.id), holidaysOf(one.id, year)]);
  const [started, loose] = user.superAdmin ? await Promise.all([hrStarted(), joinList()]) : [true, null];
  const kinds = Object.entries(LIST_LABEL) as [HrListItem["kind"], string][];
  return (
    <Page template="settings">
      <BooksHeader
        title="HR setup"
        all={all}
        one={one}
        pick={
          <Field label="School year">
            <Select name="year" defaultValue={year.id} className="w-auto">
              {years.map((y) => (
                <option key={y.id} value={y.id}>
                  {formatYear(y.label)}
                </option>
              ))}
            </Select>
          </Field>
        }
      />
      <div className="flex flex-col gap-6">
        <LockSection
          key={`${one.id} ${year.id}`}
          title={`Holidays, ${formatMonth(year.from)} to ${formatMonth(year.to)}`}
          closed={!year.id || !authorize(user, "hr.manage", { institutionId: one.id }).ok}
          onUnlock={unlockAction.bind(null, "hr", "holidays", one.id)}
          onSave={saveHolidaysAction.bind(null, one.id, year.id)}
          view={
            <>
              <Table
                label="Holidays"
                testId="holidays"
                rows={holidays}
                rowId={(h) => h.id}
                empty="No holidays in this school year yet."
                columns={[
                  {
                    key: "days",
                    header: "Days",
                    cell: (h) => (
                      <>
                        <DateText value={h.from} />
                        {h.to !== h.from && (
                          <>
                            {" to "}
                            <DateText value={h.to} />
                          </>
                        )}
                      </>
                    ),
                  },
                  { key: "name", header: "Holiday", cell: (h) => h.name },
                ]}
              />
              <p className="mt-3 text-sm text-muted-foreground">
                These days, and every Saturday and Sunday, are never leave. One list for each institution and year.
              </p>
            </>
          }
          fields={
            <>
              <Seen value={stamp(holidays)} />
              <HolidayFields rows={holidays} />
            </>
          }
        />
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
                long: true,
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
        {loose && !started && <Once list={loose} />}
        {loose && started && <Loose list={loose} />}
      </div>
    </Page>
  );
}

type LooseLogins = Awaited<ReturnType<typeof joinList>>;

/** After the start: the logins that are still nobody's, as long as there is a person without a login to be one's. */
function Loose({ list: { logins, records } }: { list: LooseLogins }) {
  const free = records.filter((r) => !r.userId);
  if (!logins.length || !free.length) return null;
  return (
    <Section title="Logins without a staff record">
      <ActionForm action={linkLoginsAction} submit="Join them" keeps>
        <p className="w-full text-sm text-muted-foreground">
          Choose the record of a login whose person works here: they get My page, and can have roles. A Super Admin
          works without one.
        </p>
        <div className="w-full">
          <Table
            label="Logins without a staff record"
            testId="loose-logins"
            phone="list"
            rows={logins}
            rowId={(l) => l.userId}
            empty={null}
            columns={[
              { key: "who", header: "Login", cell: (l) => `${l.email ?? l.name} · ${l.roles}` },
              {
                key: "record",
                header: "Staff record",
                cell: (l) => (
                  <Select
                    className="min-w-48"
                    name={`login.${l.userId}.to`}
                    defaultValue=""
                    aria-label={`Staff record of ${l.email ?? l.name}`}
                  >
                    <option value="">None</option>
                    {free.map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.name}, {r.institution}
                      </option>
                    ))}
                  </Select>
                ),
              },
            ]}
          />
        </div>
      </ActionForm>
    </Section>
  );
}

/** "Once, when HR starts": each login and class teacher's name of today with the staff record it is, checked once. */
function Once({ list: { logins, names, records } }: { list: LooseLogins }) {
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
            phone="list"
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
                    className="min-w-48"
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
