import { Plus } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { BooksHeader } from "@/components/books/BooksHeader";
import { LinkPending } from "@/components/LinkPending";
import { LockSection } from "@/components/LockSection";
import { CircularAttachment, CircularFields, NewCircular, SENDER } from "@/components/teachers/circulars";
import { WithdrawCircular } from "@/components/teachers/WithdrawCircular";
import { Badge } from "@/components/ui/badge";
import { OpenRecord, BesideRecord } from "@/components/ui/open-record";
import { buttonVariants } from "@/components/ui/button";
import { DateText } from "@/components/ui/date-text";
import { DescriptionList } from "@/components/ui/description-list";
import { Empty } from "@/components/ui/empty";
import { EmptyState } from "@/components/ui/empty-state";
import { Page } from "@/components/ui/page";
import { ROW_LINK, Table } from "@/components/ui/table";
import { Tabs } from "@/components/ui/tabs";
import { saveCircularAction } from "@/lib/actions/circulars";
import { unlockAction } from "@/lib/actions/unlock";
import { requireUser } from "@/lib/auth";
import { today } from "@/lib/db/applications";
import { hrScope } from "@/lib/db/hr/scope";
import { circularChoices, circularList, type CircularRow } from "@/lib/db/teachers/circulars";
import { yearsOf } from "@/lib/db/years";
import { forText } from "@/lib/teachers/circulars";
import { circularStamp } from "@/lib/workflows/teachers/circulars";
import { openingYear } from "@/lib/years";

// the day it was posted, in the UAE
const day = (at: Date) => at.toLocaleDateString("en-CA", { timeZone: "Asia/Dubai" });
const status = (c: CircularRow) =>
  c.withdrawnAt ? <Badge role="neutral">Withdrawn</Badge> : <Badge role="success">Posted</Badge>;

/** T5, Circulars: what the institution tells its parents and its teachers, the record of one under the list (gap 9). */
export default async function CircularsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const user = await requireUser();
  const sp = await searchParams;
  const scope = await hrScope(user, typeof sp.institution === "string" ? sp.institution : undefined, ["circular.post"]);
  if (!scope) notFound();
  const { all, one } = scope;
  const readers = sp.tab === "teachers" ? "teachers" : "parents";
  const base = `/teachers/circulars?institution=${one.id}`;
  const here = readers === "teachers" ? `${base}&tab=teachers` : base;
  const rows = await circularList(one.id, readers);
  const c = rows.find((r) => r.id === sp.open);
  const adding = sp.dialog === "new";
  // the form's grades and classes are those of the year it will be posted in; the record's are its own year's
  const year = adding ? openingYear(await yearsOf([one.id]), today()) : null;
  const [newChoices, ownChoices] = await Promise.all([
    year ? circularChoices(one.id, year.id) : { grades: [], divisions: [] },
    c && !c.withdrawnAt ? circularChoices(one.id, c.academicYearId, c.audience) : { grades: [], divisions: [] },
  ]);

  return (
    <Page template="list" className="grid gap-5">
      <BesideRecord>
        <div>
          <BooksHeader
            title="Circulars"
            count={rows.length}
            all={all}
            one={one}
            keep={readers === "teachers" ? { tab: readers } : {}}
            actions={
              <Link href={`${here}&dialog=new`} scroll={false} prefetch={false} className={buttonVariants()}>
                <Plus aria-hidden="true" />
                New circular
                <LinkPending />
              </Link>
            }
          />
          <Tabs
            label="Circulars"
            className="mb-4"
            items={[
              { href: base, label: "For parents", current: readers === "parents" },
              { href: `${base}&tab=teachers`, label: "For teachers", current: readers === "teachers" },
            ]}
          />
          <Table
            label="Circulars"
            testId="circulars"
            rows={rows}
            rowId={(r) => r.id}
            rowCurrent={(r) => r.id === c?.id}
            empty={<EmptyState centered>No circular for {readers} yet.</EmptyState>}
            columns={[
              {
                key: "title",
                header: "Title",
                cell: (r) => (
                  <Link prefetch={false} href={`${here}&open=${r.id}#circular`} className={ROW_LINK}>
                    {r.title}
                    <LinkPending />
                  </Link>
                ),
              },
              { key: "from", header: "From", phone: "line", cell: (r) => SENDER[r.sender] },
              { key: "for", header: "For", phone: "line", cell: (r) => forText(r.readers, r.audience) },
              {
                key: "posted",
                header: "Posted",
                phone: "line",
                type: "date",
                cell: (r) => <DateText value={day(r.postedAt)} />,
              },
              { key: "status", header: "Status", type: "status", cell: status },
            ]}
          />
        </div>
      </BesideRecord>
      {c && (
        <OpenRecord
          id="circular"
          back={{ href: here, label: "Circulars" }}
          className="max-w-3xl"
          testId="circular-record"
        >
          <LockSection
            key={c.id}
            title={c.title}
            closed={!!c.withdrawnAt}
            onUnlock={unlockAction.bind(null, "circular", "circular", c.id)}
            onSave={saveCircularAction.bind(null, c.id)}
            view={
              <DescriptionList
                columns={2}
                items={[
                  { label: "Text", value: <span className="whitespace-pre-line">{c.text}</span> },
                  { label: "For", value: forText(c.readers, c.audience) },
                  {
                    label: c.fileName ? "File" : "Link",
                    value: c.fileName || c.link ? <CircularAttachment c={c} /> : <Empty />,
                  },
                  { label: "From", value: SENDER[c.sender] },
                  { label: "Posted", value: <DateText value={day(c.postedAt)} /> },
                  ...(c.withdrawnAt ? [{ label: "Status", value: status(c) }] : []),
                ]}
              />
            }
            fields={<CircularFields c={c} seen={circularStamp(c, c.audience)} choices={ownChoices} />}
          />
          {!c.withdrawnAt && <WithdrawCircular key={c.id} id={c.id} title={c.title} />}
        </OpenRecord>
      )}
      {adding && <NewCircular institutionId={one.id} readers={readers} choices={newChoices} closeHref={here} />}
    </Page>
  );
}
