import { Plus } from "lucide-react";
import Link from "next/link";
import { DialogForm } from "@/components/books/DialogForm";
import { Dialog } from "@/components/Dialog";
import { LinkPending } from "@/components/LinkPending";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Field } from "@/components/ui/field";
import { MetaList } from "@/components/ui/meta-list";
import { Section } from "@/components/ui/section";
import { Select } from "@/components/ui/select";
import { ROW_LINK, Table } from "@/components/ui/table";
import { nameActingTeacherAction } from "@/lib/actions/teachers";
import { authorize, type AuthUser } from "@/lib/authz";
import { today } from "@/lib/db/applications";
import { appraisalsToFill } from "@/lib/db/hr/appraisals";
import { onList } from "@/lib/db/teachers/list";
import { academicsToday } from "@/lib/db/teachers/needs";
import { formatDate } from "@/lib/format";
import { leaveKind, leaveState } from "@/lib/teachers/labels";
import { appraisalNeeds, NEED_TAGS, teacherNeeds, type ToName } from "@/lib/teachers/needs";

/** The window of gap 6: the one field of Add leave. */
async function NameActing({ room, closeHref }: { room: ToName; closeHref: string }) {
  const teachers = await onList(room.institutionId);
  return (
    <Dialog title="Name an acting teacher" closeHref={closeHref} closeButton={false}>
      <DialogForm
        action={nameActingTeacherAction.bind(null, room.institutionId, room.divisionId, room.leaveId)}
        submit="Save"
        closeHref={closeHref}
      >
        <Field label={`Acting class teacher of ${room.label}`} required>
          <Select name="staffId" defaultValue="" required>
            <option value="" disabled>
              Choose a teacher
            </option>
            {teachers
              .filter((t) => t.id !== room.staffId)
              .map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
          </Select>
        </Field>
        <p className="text-sm text-muted-foreground">
          {room.name} is on long leave {formatDate(room.from)} to {formatDate(room.to)}.
        </p>
      </DialogForm>
    </Dialog>
  );
}

const rowLink = `${ROW_LINK} whitespace-nowrap`;

/** T1's two new parts of Academics' dashboard: what waits for the coordinator, and the teachers today and to come. */
export async function AcademicsToday({
  user,
  institutions,
  institutionId,
  acting,
  leave,
}: {
  user: AuthUser;
  institutions: { id: string; name: string }[];
  institutionId?: string;
  /** The class and the leave the "Name an acting teacher" window is open for. */
  acting?: string | string[];
  leave?: string | string[];
}) {
  const shown = institutions.filter(
    (i) => (!institutionId || i.id === institutionId) && authorize(user, "teachers.manage", { institutionId: i.id }).ok,
  );
  if (!shown.length) return null;
  const day = today();
  const several = shown.length > 1;
  const [of, appraisals] = await Promise.all([
    Promise.all(shown.map(async (i) => ({ ...i, ...(await academicsToday(i.id, day)) }))),
    appraisalsToFill(),
  ]);
  const needs = [
    ...of.flatMap((i) =>
      teacherNeeds(i.id, i.classes, i.toName).map((n) => ({
        ...n,
        // the window opens over the institution on show
        href: n.tag === "To name" && institutionId ? `${n.href}&institution=${institutionId}` : n.href,
        of: several ? i.name : null,
      })),
    ),
    ...appraisalNeeds(user, appraisals, institutionId).map((n) => ({ ...n, of: null })),
  ].sort((a, b) => NEED_TAGS.indexOf(a.tag) - NEED_TAGS.indexOf(b.tag));
  const named = <T extends object>(rows: (i: (typeof of)[number]) => T[]) =>
    of.flatMap((i) => rows(i).map((r) => ({ ...r, at: i.id, of: several ? i.name : null })));
  const away = named((i) => i.away);
  const covered = named((i) => i.classes.filter((c) => c.on?.coordinator));
  const coming = named((i) => i.coming);
  const room = of.flatMap((i) => i.toName).find((r) => r.divisionId === acting && r.leaveId === leave);
  const here = `/dashboard/academics${institutionId ? `?institution=${institutionId}` : ""}`;

  return (
    <div className="grid items-start gap-x-8 gap-y-6 lg:grid-cols-3">
      <Section title="Needs action" className="min-w-0 lg:col-span-2">
        <Table
          label="Needs action"
          testId="needs-action"
          phone="list"
          rows={needs}
          rowId={(n) => n.key}
          empty={<EmptyState>Nothing waits for you.</EmptyState>}
          columns={[
            {
              key: "when",
              header: "When",
              phone: "end",
              type: "status",
              cell: (n) => <Badge role={n.role}>{n.tag}</Badge>,
            },
            {
              key: "what",
              header: "What",
              phone: "title",
              cell: (n) => (
                <>
                  {n.text}
                  {n.of && <MetaList>{n.of}</MetaList>}
                </>
              ),
            },
            {
              key: "link",
              header: "",
              cell: (n) => (
                <Link href={n.href} prefetch={false} className={rowLink} aria-label={`${n.link}: ${n.text}`}>
                  {n.link}
                  <LinkPending />
                </Link>
              ),
            },
          ]}
        />
      </Section>
      <div className="grid min-w-0 gap-6">
        <Section
          title="Teachers away today"
          actions={
            // with two institutions on show, the leave page's own tabs say whose it is
            <Link
              href={several ? "/teachers/leave" : `/teachers/leave?institution=${shown[0].id}&dialog=add`}
              prefetch={false}
              className={buttonVariants({ variant: "link" })}
            >
              <Plus aria-hidden="true" />
              Add leave
            </Link>
          }
        >
          <Table
            label="Teachers away today"
            testId="away-today"
            rows={away}
            rowId={(l) => `${l.at}:${l.id}`} // who teaches at both is in both lists
            empty={<EmptyState>Nobody is away.</EmptyState>}
            columns={[
              {
                key: "who",
                header: "Who",
                cell: (l) => (
                  <>
                    {l.name}
                    <MetaList>
                      {[
                        [l.jobTitle, l.classTeacherOf && `class teacher of ${l.classTeacherOf}`]
                          .filter(Boolean)
                          .join(", "),
                        `${leaveKind(l)}${l.entered ? `, entered ${l.entered}` : ""}`,
                      ]
                        .filter(Boolean)
                        .join(". ")}
                      {l.of}
                    </MetaList>
                  </>
                ),
              },
              {
                key: "state",
                header: "Leave",
                type: "status",
                cell: (l) => <Badge role={leaveState(l.decision).role}>{leaveState(l.decision).label}</Badge>,
              },
            ]}
          />
          {covered.length > 0 && (
            <ul className="divide-y text-sm max-md:mt-3" data-testid="covered-today">
              {covered.map((c) => (
                <li
                  key={c.divisionId}
                  className="flex flex-wrap items-center justify-between gap-x-4 py-2 max-md:flex-nowrap max-md:py-3 max-md:last:pb-0"
                >
                  <div>
                    {c.label} has no teacher today
                    <MetaList>
                      {/* the button beside it says so on a phone */}
                      <span data-desk="">You record its absences and answer its requests</span>
                      {c.of}
                    </MetaList>
                  </div>
                  <Link
                    href={`/class/${c.divisionId}/absences?dialog=record`}
                    prefetch={false}
                    className={`${rowLink} max-md:rounded-lg max-md:bg-(--soft) max-md:px-3 max-md:py-3`}
                    aria-label={`Record absence: ${c.label}`}
                  >
                    Record absence
                    <LinkPending />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Section>
        <Section title="Coming up">
          <Table
            label="Coming up"
            testId="coming-up"
            rows={coming}
            rowId={(l) => `${l.at}:${l.id}`}
            empty={<EmptyState>No long leave is planned.</EmptyState>}
            columns={[
              {
                key: "who",
                header: "Who",
                cell: (l) => (
                  <>
                    {l.name}
                    <MetaList>
                      {l.text}
                      {l.of}
                    </MetaList>
                  </>
                ),
              },
              { key: "state", header: "Leave", type: "status", cell: () => <Badge role="info">Planned</Badge> },
            ]}
          />
        </Section>
      </div>
      {room && <NameActing room={room} closeHref={here} />}
    </div>
  );
}
