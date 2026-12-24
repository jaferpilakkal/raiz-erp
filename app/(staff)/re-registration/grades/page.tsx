import Link from "next/link";
import { notFound } from "next/navigation";
import { ActionForm } from "@/components/ActionForm";
import { DialogForm } from "@/components/books/DialogForm";
import { Dialog } from "@/components/Dialog";
import { PickerForm } from "@/components/PickerForm";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Empty } from "@/components/ui/empty";
import { EmptyState } from "@/components/ui/empty-state";
import { Field } from "@/components/ui/field";
import { Textarea } from "@/components/ui/input";
import { MetaList } from "@/components/ui/meta-list";
import { Page } from "@/components/ui/page";
import { PageHeader } from "@/components/ui/page-header";
import { ScopeBar } from "@/components/ui/scope-bar";
import { ScrollBox } from "@/components/ui/scroll-box";
import { Select } from "@/components/ui/select";
import { REREG_ROLE } from "@/components/ui/status-roles";
import { Table } from "@/components/ui/table";
import { setStaysAction } from "@/lib/actions/reregistration";
import { requireUser } from "@/lib/auth";
import { may } from "@/lib/authz";
import { today } from "@/lib/db/applications";
import { staysScreen, type Place } from "@/lib/db/reregistration";
import { formatClass, formatDate, formatGrade, formatYear } from "@/lib/format";

const one = (v: string | string[] | undefined) => (typeof v === "string" ? v : undefined);

/** A mark can be given or taken back: nothing answered or approved yet, and the grade has its next grade. */
const open = (p: Place) => !p.placed && !p.answer && p.next !== undefined;

const answerOf = (p: Place) =>
  p.placed || p.answer === "re_register"
    ? "Re-registered"
    : p.answer === "not_coming_back"
      ? "Not coming back"
      : p.next === null
        ? null
        : "Not answered";

/** Y2 (stage 5, DR-49): every child moves up unless the coordinator marks them here to stay in the same grade. */
export default async function StaysPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const user = await requireUser();
  if (!may(user, "rereg.stays")) notFound();
  const sp = await searchParams;
  const s = await staysScreen(user, {
    institutionId: one(sp.institution),
    classId: one(sp.class),
    show: one(sp.show),
  });
  const { institution: inst, now, next } = s;
  const query = new URLSearchParams({ institution: inst?.id ?? "", class: s.classId ?? "all", show: s.show });
  const here = `/re-registration/grades?${query}`;
  const marking = s.rows.find((p) => p.enrolmentId === one(sp.stays) && !p.staysAt && open(p));

  const nextCell = (p: Place) => {
    if (p.answer === "not_coming_back") return <Empty />;
    if (p.staysAt)
      return (
        <>
          <strong>{formatGrade(p.grade)} again</strong>
          <span className="block text-xs text-muted-foreground">
            {p.staysBy}, {formatDate(today(p.staysAt))}
          </span>
          {p.staysNote && <span className="block text-xs text-muted-foreground">{p.staysNote}</span>}
        </>
      );
    if (p.next === undefined) return "Not set";
    if (p.next === null) return "Finishes";
    const other = p.next.institutionId !== inst?.id;
    return `${formatGrade(p.next.grade)}${other ? ` · ${p.next.institution}` : ""}`;
  };

  return (
    <Page template="list" className="grid gap-5">
      <PageHeader title="Re-registration" meta={next && <MetaList>{formatYear(next.label)}</MetaList>} />
      {inst && (
        <PickerForm data-testid="pickers">
          <ScopeBar label="Scope">
            <Field label="Institution">
              {s.institutions.length > 1 ? (
                <Select className="w-auto" name="institution" defaultValue={inst.id} aria-label="Institution">
                  {s.institutions.map((i) => (
                    <option key={i.id} value={i.id}>
                      {i.name}
                    </option>
                  ))}
                </Select>
              ) : (
                <span className="py-2 font-semibold">{inst.name}</span>
              )}
            </Field>
            {now && next && (
              <>
                <Field label="Class">
                  <Select className="w-auto" name="class" defaultValue={s.classId ?? "all"} aria-label="Class">
                    <option value="all">All classes</option>
                    {s.classes.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.label}
                      </option>
                    ))}
                  </Select>
                </Field>
                <Field label="Show">
                  <Select className="w-auto" name="show" defaultValue={s.show} aria-label="Show">
                    <option value="all">All students</option>
                    <option value="stays">Stays in the same grade</option>
                  </Select>
                </Field>
              </>
            )}
          </ScopeBar>
        </PickerForm>
      )}

      {!inst || !now || !next ? (
        <EmptyState>
          {!inst
            ? "No institution assigned yet."
            : !now
              ? "No school year yet."
              : `There is no school year after ${formatYear(now.label)} yet. The super admin adds it in Masters.`}
        </EmptyState>
      ) : (
        <ScrollBox className="overflow-x-auto">
          <Table
            label="Students and their next year"
            rows={s.rows}
            rowId={(p) => p.enrolmentId}
            empty={
              <EmptyState centered>
                {s.show === "stays"
                  ? "No student is marked to stay in the same grade."
                  : `No student has a place in ${formatYear(now.label)} yet.`}
              </EmptyState>
            }
            columns={[
              { key: "name", header: "Student", cell: (p) => <span className="font-semibold">{p.name}</span> },
              {
                key: "no",
                header: "Admission no.",
                cell: (p) => <span className="whitespace-nowrap">{p.admissionNo}</span>,
              },
              // with one class chosen the picker says it
              ...(s.classId
                ? []
                : [
                    {
                      key: "class",
                      header: "Class",
                      cell: (p: Place) =>
                        p.divisionId ? formatClass(p.grade, p.division) : `${formatGrade(p.grade)}, no class yet`,
                    },
                  ]),
              { key: "next", header: "Next year", cell: nextCell },
              {
                key: "answer",
                header: "Answer",
                type: "status",
                cell: (p) => {
                  const a = answerOf(p);
                  return a ? <Badge role={REREG_ROLE[a]}>{a}</Badge> : <Empty />;
                },
              },
              {
                key: "action",
                header: "",
                type: "actions",
                cell: (p) =>
                  !open(p) ? null : p.staysAt ? (
                    <ActionForm
                      key={p.enrolmentId}
                      action={setStaysAction.bind(null, p.enrolmentId, false)}
                      submit={p.up === null ? "Finishes" : "Moves up"}
                      className="flex flex-wrap items-center justify-end gap-2 text-sm"
                    />
                  ) : (
                    <Link
                      prefetch={false}
                      scroll={false}
                      href={`${here}&stays=${p.enrolmentId}`}
                      className={buttonVariants({ variant: "secondary" })}
                    >
                      Stays
                    </Link>
                  ),
              },
            ]}
          />
        </ScrollBox>
      )}

      {marking && (
        <Dialog
          key={marking.enrolmentId}
          title={`${marking.name} stays in ${formatGrade(marking.grade)}?`}
          closeHref={here}
          closeButton={false}
        >
          <DialogForm
            action={setStaysAction.bind(null, marking.enrolmentId, true)}
            submit={`Stays in ${formatGrade(marking.grade)}`}
            closeHref={here}
          >
            <p className="text-sm">
              The parent sees “{formatGrade(marking.grade)} again” on the re-registration page. Speak to them first.
            </p>
            <Field label="Note for the office" htmlFor="stays-note">
              <Textarea id="stays-note" name="note" maxLength={300} rows={2} />
            </Field>
          </DialogForm>
        </Dialog>
      )}
    </Page>
  );
}
