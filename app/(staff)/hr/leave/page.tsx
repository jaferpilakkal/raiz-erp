import Link from "next/link";
import { notFound } from "next/navigation";
import { ActionForm } from "@/components/ActionForm";
import { BooksHeader } from "@/components/books/BooksHeader";
import { DialogForm } from "@/components/books/DialogForm";
import { Seen } from "@/components/books/Seen";
import { Dialog } from "@/components/Dialog";
import { LeaveFields, VerifyFields } from "@/components/hr/LeaveFields";
import { ReloadOnChange } from "@/components/ReloadOnChange";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { DateText } from "@/components/ui/date-text";
import { EmptyList } from "@/components/ui/empty-state";
import { Field } from "@/components/ui/field";
import { FilterBar, filtersOn } from "@/components/ui/filter-bar";
import { MetaList } from "@/components/ui/meta-list";
import { Page } from "@/components/ui/page";
import { Select } from "@/components/ui/select";
import { Table, type Column } from "@/components/ui/table";
import { AddLink } from "@/components/ui/page-header";
import { addLeaveAction, removeLeaveAction, verifyLeaveAction } from "@/lib/actions/hr";
import { requireUser } from "@/lib/auth";
import { authorize } from "@/lib/authz";
import { today } from "@/lib/db/applications";
import { holidaysOf, leaveList, leaveMonths, leavePeople, leaveStamp, type LeaveRow } from "@/lib/db/hr/leave";
import { hrScope } from "@/lib/db/hr/scope";
import { hrYears } from "@/lib/db/hr/years";
import { formatDate, formatDateTime, formatMonth } from "@/lib/format";
import { daysLabel, daysText, leaveDays } from "@/lib/hr/days";
import { UNPAID_FROM } from "@/lib/hr/labels";
import { leaveFilters } from "@/lib/validators/hr";

const STATE = { open: "To verify", paid: "Paid", unpaid: "Unpaid" } as const;

/** H6, Leave: entered on the day by whoever hears of it, "to verify" until HR decides how it is paid. */
export default async function LeavePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const user = await requireUser();
  const sp = await searchParams;
  const scope = await hrScope(user, typeof sp.institution === "string" ? sp.institution : undefined);
  if (!scope) notFound();
  const { all, one } = scope;
  const day = today();
  const f = leaveFilters.parse(sp);
  const from = f.from ?? day.slice(0, 7);
  const [rows, months, everyone, holidays] = await Promise.all([
    leaveList(one.id, { ...f, from: `${from}-01` }),
    leaveMonths(one.id, day),
    // somebody who left this year may still have a leave nobody entered
    hrYears(one.id, day).then(({ now }) => leavePeople(one.id, now.from)),
    holidaysOf(one.id),
  ]);
  const verifies = authorize(user, "hr.manage", { institutionId: one.id }).ok;
  const people = verifies ? everyone : everyone.filter((p) => p.teacher);

  const kept = new URLSearchParams({ institution: one.id, from });
  if (f.person) kept.set("person", f.person);
  if (f.state) kept.set("state", f.state);
  const here = `/hr/leave?${kept}`;
  const opened = verifies ? rows.find((l) => l.id === sp.leave) : undefined;
  const applied = filtersOn([
    ["person", everyone.find((p) => p.id === f.person)?.name],
    ["state", f.state && STATE[f.state]],
  ]);
  const clearHref = `/hr/leave?institution=${one.id}`;

  const columns: Column<LeaveRow>[] = [
    { key: "who", header: "Who", cell: (l) => l.name },
    {
      key: "dates",
      header: "Dates",
      phone: "line",
      cell: (l) => (
        <MetaList>
          <span className="text-sm text-foreground">
            <DateText value={l.from} />
            {l.to !== l.from && (
              <>
                {" to "}
                <DateText value={l.to} />
              </>
            )}
          </span>
          {l.half && "half day"}
          {l.long && "long leave"}
        </MetaList>
      ),
    },
    { key: "days", header: "Days", type: "numeric", cell: (l) => daysText(leaveDays(l, holidays)) },
    {
      key: "by",
      header: "Entered by",
      cell: (l) =>
        l.enteredBy && (
          <MetaList>
            <span className="text-sm text-foreground">{l.enteredBy}</span>
            {l.enteredAs}
          </MetaList>
        ),
    },
    {
      key: "state",
      header: "State",
      phone: "end",
      cell: (l) => (
        <div className="flex flex-wrap items-center gap-x-3 text-left max-md:flex-col max-md:items-end max-md:text-right">
          <Badge role={l.decision === null ? "warning" : l.decision === "unpaid" ? "neutral" : "success"}>
            {STATE[l.decision === null ? "open" : l.decision === "unpaid" ? "unpaid" : "paid"]}
          </Badge>
          {l.decision && (
            <span className="text-xs text-muted-foreground max-md:max-w-32">
              {l.unpaidFrom ? `off ${UNPAID_FROM[l.unpaidFrom]}` : (l.reason ?? "medical certificate received")}
            </span>
          )}
        </div>
      ),
    },
  ];
  if (verifies)
    columns.push({
      key: "actions",
      header: "",
      type: "actions",
      cell: (l) => (
        <Link
          href={`${here}&leave=${l.id}`}
          scroll={false}
          prefetch={false}
          className={buttonVariants({ variant: l.decision ? "secondary" : "primary", size: "sm" })}
          aria-label={`${l.decision ? "Change" : "Verify"} the leave of ${l.name}, ${formatDate(l.from)}`}
        >
          {l.decision ? "Change" : "Verify"}
        </Link>
      ),
    });

  return (
    <Page template="list">
      <BooksHeader
        title="Leave"
        all={all}
        one={one}
        actions={
          authorize(user, "leave.enter", { institutionId: one.id }).ok && (
            <AddLink href={`${here}&leave=add`} scroll={false}>
              Add leave
            </AddLink>
          )
        }
      />
      <div className="grid gap-4">
        <ReloadOnChange>
          <FilterBar label="Leave filters" applied={applied} clearHref={clearHref}>
            <input type="hidden" name="institution" value={one.id} />
            <Field label="From">
              <Select className="w-auto" name="from" defaultValue={from}>
                {[...new Set([...months, from])].map((m) => (
                  <option key={m} value={m}>
                    {formatMonth(m)}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Who">
              <Select className="w-auto" name="person" defaultValue={f.person ?? ""}>
                <option value="">Everyone</option>
                {everyone.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="State">
              <Select className="w-auto" name="state" defaultValue={f.state ?? ""}>
                <option value="">All states</option>
                {Object.entries(STATE).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </Select>
            </Field>
          </FilterBar>
        </ReloadOnChange>
        <Table
          label="Leave"
          phone="cards"
          testId="leave"
          showCount
          rows={rows}
          rowId={(l) => l.id}
          person={(l) => l.name}
          columns={columns}
          empty={
            <EmptyList
              what="leave"
              none={`No leave from ${formatMonth(from)} on.`}
              applied={applied}
              clearHref={clearHref}
            />
          }
        />
      </div>
      {sp.leave === "add" && authorize(user, "leave.enter", { institutionId: one.id }).ok && (
        <Dialog title="Add leave" closeHref={here} closeButton={false}>
          <DialogForm action={addLeaveAction} submit="Add leave" closeHref={here}>
            <LeaveFields people={people} holidays={holidays} today={day} />
            {!verifies && <p className="text-sm text-muted-foreground">HR enters the leave of other staff.</p>}
          </DialogForm>
        </Dialog>
      )}
      {opened && (
        <Dialog
          key={opened.id}
          title={`${opened.decision ? "Change" : "Verify"}: ${opened.name}, ${formatDate(opened.from)}${opened.to === opened.from ? "" : ` to ${formatDate(opened.to)}`}, ${daysLabel(leaveDays(opened, holidays))}`}
          closeHref={here}
          closeButton={false}
        >
          <DialogForm
            action={verifyLeaveAction.bind(null, opened.id)}
            submit={opened.decision ? "Save" : "Verify"}
            closeHref={here}
          >
            <Seen value={leaveStamp(opened)} />
            <VerifyFields {...opened} />
            <p className="text-sm text-muted-foreground">
              {opened.verifiedAt
                ? `Verified by ${opened.verifiedBy ?? "somebody who left"}, ${formatDateTime(opened.verifiedAt)}.`
                : "Raiz keeps who verified it and when."}
            </p>
          </DialogForm>
          <div className="mt-6 border-t pt-4">
            <ActionForm action={removeLeaveAction.bind(null, opened.id)} submit="Remove leave" danger>
              <p className="w-full text-muted-foreground">
                Entered by mistake, or with wrong dates? Remove it, and add it again if needed.
              </p>
            </ActionForm>
          </div>
        </Dialog>
      )}
    </Page>
  );
}
