import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ActionForm } from "@/components/ActionForm";
import { AnswerForParent } from "@/components/AnswerForParent";
import { LinkPending } from "@/components/LinkPending";
import { PickerForm } from "@/components/PickerForm";
import { ReloadOnChange } from "@/components/ReloadOnChange";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Empty } from "@/components/ui/empty";
import { EmptyList, EmptyState } from "@/components/ui/empty-state";
import { ExportMenu } from "@/components/ui/export-menu";
import { Field } from "@/components/ui/field";
import { Figure, Figures } from "@/components/ui/figures";
import { FilterBar, filtersOn } from "@/components/ui/filter-bar";
import { Input } from "@/components/ui/input";
import { InstitutionName } from "@/components/ui/institution-name";
import { MetaList } from "@/components/ui/meta-list";
import { Page } from "@/components/ui/page";
import { PageHeader } from "@/components/ui/page-header";
import { ScopeBar } from "@/components/ui/scope-bar";
import { ScrollBox } from "@/components/ui/scroll-box";
import { Select } from "@/components/ui/select";
import { STATUS_ROLE } from "@/components/ui/status-roles";
import { ROW_LINK, Table, type Column } from "@/components/ui/table";
import { Tabs } from "@/components/ui/tabs";
import { notComingForParentAction, remindAllAction } from "@/lib/actions/reregistration";
import { STATUS_LABEL } from "@/lib/applications/labels";
import { requireUser } from "@/lib/auth";
import { authorize, may } from "@/lib/authz";
import { today } from "@/lib/db/applications";
import {
  ANSWER_TABS,
  answersScreen,
  answerStatus,
  canAnswer,
  nextLabel,
  type AnswerRow,
  type AnswerTab,
} from "@/lib/db/reregistration";
import { formatClass, formatDate, formatGrade, formatPhone, formatYear } from "@/lib/format";
import { parseAnswersPick } from "@/lib/validators/reregistration";

export const metadata: Metadata = { title: "Re-registration | Raiz" };

const NONE: Record<AnswerTab, string> = {
  not_answered: "Every parent who is asked has answered.",
  re_registered: "No student is re-registered yet.",
  not_coming_back: "No parent has said that their child is not coming back.",
};

/** Y5 (stage 5, DR-49): who has answered, for the admission officer and the institution admin. */
export default async function ReRegistrationPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const user = await requireUser();
  if (!may(user, "rereg.manage")) notFound();
  const sp = await searchParams;
  const s = await answersScreen(user, parseAnswersPick(sp));
  const { institution: inst, now, window, tab } = s;
  const opened = !!window?.reregOpenedAt;
  const multi = s.institutions.length > 1;
  const scope = { institution: inst?.id ?? "", tab };
  const query = new URLSearchParams({ ...scope, class: s.classId ?? "", q: s.q });
  const here = `/re-registration?${query}`;
  const answering = s.rows.find((r) => r.enrolmentId === sp.answer && canAnswer(r));
  const applied = filtersOn([
    ["class", s.classId && s.classes.find((c) => c.id === s.classId)!.label],
    ["q", s.q && `Search: ${s.q}`],
  ]);

  const studentName = (r: AnswerRow) =>
    tab === "re_registered" &&
    r.applicationId &&
    r.formInstitutionId &&
    authorize(user, "application.review", { institutionId: r.formInstitutionId }).ok ? (
      <Link prefetch={false} href={`/applications/${r.applicationId}`} className={ROW_LINK}>
        {r.name}
        <LinkPending />
      </Link>
    ) : (
      <span className="font-semibold">{r.name}</span>
    );
  const sub = "block text-xs text-muted-foreground";
  const ofTab: Record<AnswerTab, Column<AnswerRow>[]> = {
    not_answered: [
      {
        key: "reminded",
        header: "Last reminder",
        type: "date",
        cell: (r) =>
          r.reminderQueuedAt ? "Waiting to be sent" : r.remindedAt ? formatDate(today(r.remindedAt)) : <Empty />,
      },
    ],
    re_registered: [
      { key: "next", header: "Next year", cell: (r) => (r.next ? nextLabel(r) : <Empty />) },
      {
        key: "form",
        header: "Form",
        type: "status",
        cell: (r) => <Badge role={STATUS_ROLE[answerStatus(r)]}>{STATUS_LABEL[answerStatus(r)]}</Badge>,
      },
    ],
    not_coming_back: [
      {
        key: "reason",
        header: "Reason",
        cell: (r) => (
          <>
            {r.reason ?? <Empty />}
            {r.saidSo && <span className={sub}>{r.saidSo}</span>}
          </>
        ),
      },
    ],
  };
  const columns: Column<AnswerRow>[] = [
    {
      key: "name",
      header: "Student",
      phone: "title",
      cell: (r) => (
        <>
          {studentName(r)}
          {r.staysAt && <span className={sub}>Stays in {formatGrade(r.grade)}</span>}
          {/* what the coordinator wrote for the office (Y2) */}
          {r.staysNote && <span className={sub}>{r.staysNote}</span>}
        </>
      ),
    },
    { key: "class", header: "Class", phone: "line", cell: (r) => formatClass(r.grade, r.division) },
    {
      key: "parent",
      header: "Parent",
      phone: "line",
      cell: (r) => (
        <>
          {r.parent.name ?? <Empty />}
          {r.parent.mobile && <span className={`${sub} whitespace-nowrap`}>{formatPhone(r.parent.mobile)}</span>}
        </>
      ),
    },
    ...ofTab[tab],
    {
      key: "action",
      header: "",
      type: "actions",
      cell: (r) =>
        canAnswer(r) && (
          <Link
            prefetch={false}
            scroll={false}
            href={`${here}&answer=${r.enrolmentId}`}
            className={buttonVariants({ variant: "secondary" })}
          >
            Answer for the parent
          </Link>
        ),
    },
  ];

  return (
    <Page template="list" className="grid gap-5">
      <PageHeader
        title="Re-registration"
        meta={
          window && (
            <MetaList>
              {formatYear(window.label)}
              {inst && !multi && <InstitutionName name={inst.name} />}
              {opened &&
                (s.open
                  ? `Open until ${formatDate(window.reregCloses!)}`
                  : `Closed on ${formatDate(window.reregCloses!)}. You can still answer for a parent who calls.`)}
            </MetaList>
          )
        }
        actions={
          inst &&
          opened && (
            <>
              <ExportMenu href={`/api/re-registration/export?${query}`} />
              {tab === "not_answered" && s.open && s.counts.not_answered > 0 && (
                <ActionForm
                  key={inst.id}
                  action={remindAllAction.bind(null, inst.id)}
                  submit={`Remind all ${s.counts.not_answered}`}
                  primary
                />
              )}
            </>
          )
        }
      />
      {inst && multi && (
        <PickerForm data-testid="pickers">
          <input type="hidden" name="tab" value={tab} />
          <ScopeBar label="Scope">
            <Field label="Institution">
              <Select className="w-auto" name="institution" defaultValue={inst.id} aria-label="Institution">
                {s.institutions.map((i) => (
                  <option key={i.id} value={i.id}>
                    {i.name}
                  </option>
                ))}
              </Select>
            </Field>
          </ScopeBar>
        </PickerForm>
      )}

      {!inst || !now || !window || !opened ? (
        <EmptyState>
          {!inst
            ? "No institution assigned yet."
            : !now
              ? "No school year yet."
              : !window
                ? `There is no school year after ${formatYear(now.label)} yet. The super admin adds it in Masters.`
                : `Re-registration has not opened yet.${window.reregOpens ? ` It opens on ${formatDate(window.reregOpens)}.` : ""}`}
        </EmptyState>
      ) : (
        <>
          <Figures testId="answer-figures">
            {Object.entries(ANSWER_TABS).map(([t, label]) => (
              <Figure key={t} label={label} value={s.counts[t as AnswerTab]} />
            ))}
            {s.finish.count > 0 && <Figure label={`Finish ${s.finish.grades}`} value={s.finish.count} />}
          </Figures>
          <Tabs
            label="Answer"
            items={Object.entries(ANSWER_TABS).map(([t, label]) => ({
              href: `/re-registration?${new URLSearchParams({ ...scope, tab: t })}`,
              label,
              count: s.counts[t as AnswerTab],
              current: t === tab,
            }))}
          />
          <ReloadOnChange key={`${inst.id}-${tab}`}>
            <FilterBar
              label="Filter students"
              applied={applied}
              clearHref={`/re-registration?${new URLSearchParams(scope)}`}
              align="end"
              search={
                <Field label="Find" className="min-w-0 flex-[1_1_14rem]">
                  <Input name="q" type="search" defaultValue={s.q} placeholder="Name, admission number or mobile" />
                </Field>
              }
            >
              <input type="hidden" name="institution" value={inst.id} />
              <input type="hidden" name="tab" value={tab} />
              <Field label="Class" className="w-44">
                <Select name="class" defaultValue={s.classId ?? ""}>
                  <option value="">All classes</option>
                  {s.classes.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.label}
                    </option>
                  ))}
                </Select>
              </Field>
            </FilterBar>
          </ReloadOnChange>
          <ScrollBox className="min-w-0 overflow-x-auto">
            <Table
              label="Students and their answers"
              rows={s.rows}
              rowId={(r) => r.enrolmentId}
              person={(r) => r.name}
              columns={columns}
              empty={
                <EmptyList
                  what="students"
                  none={NONE[tab]}
                  applied={applied}
                  clearHref={`/re-registration?${new URLSearchParams(scope)}`}
                />
              }
            />
          </ScrollBox>
        </>
      )}

      {answering && (
        <AnswerForParent
          key={answering.enrolmentId}
          enrolmentId={answering.enrolmentId}
          name={answering.name}
          closeHref={here}
          action={notComingForParentAction.bind(null, answering.enrolmentId)}
        />
      )}
    </Page>
  );
}
