import { notFound } from "next/navigation";
import { AddRow } from "@/components/AddRow";
import { BooksHeader } from "@/components/books/BooksHeader";
import { OpeningFields, type OpeningRow } from "@/components/books/OpeningFields";
import { Seen } from "@/components/books/Seen";
import { LockSection } from "@/components/LockSection";
import { NameFields } from "@/components/NameFields";
import { Checkbox } from "@/components/ui/checkbox";
import { DateText } from "@/components/ui/date-text";
import { EmptyState } from "@/components/ui/empty-state";
import { Hint } from "@/components/ui/help";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Money } from "@/components/ui/money";
import { Page } from "@/components/ui/page";
import { Table } from "@/components/ui/table";
import { Tag } from "@/components/ui/tag";
import {
  saveCategoriesAction,
  saveDirectorsAction,
  saveIncomeCategoriesAction,
  saveMoneyAccountsAction,
  saveOpeningAction,
} from "@/lib/actions/books";
import { unlockAction } from "@/lib/actions/unlock";
import { requireUser } from "@/lib/auth";
import { authorize } from "@/lib/authz";
import { OPENING_KINDS, type OpeningKind } from "@/lib/books/opening";
import { seenOf } from "@/lib/books/seen";
import { db } from "@/lib/db/client";
import { pickable } from "@/lib/db/books/people";
import { booksScope } from "@/lib/db/books/scope";
import { booksSetup, type BooksSetup } from "@/lib/db/books/setup";
import { formatFils, formatYearStart } from "@/lib/format";

type Opening = BooksSetup["opening"][number];
const isKind = (key: string | null): key is OpeningKind => !!key && Object.hasOwn(OPENING_KINDS, key);
/** Raiz's own income categories. */
const OWN_INCOME: Record<string, string> = {
  fees: "Raiz's own: can be renamed, never switched off. Fee collection posts here. On Receive income it means fees taken outside Raiz.",
  others: "Raiz's own. A note is required on each entry.",
};
const sumOf = (rows: Opening[]) => rows.reduce((s, r) => s + Math.abs(r.fils), 0);

/** A line of the opening list as it is read: "Unpaid bill: Example Bus Company", what it is for under it. */
function OpeningName({ r }: { r: Opening }) {
  if (r.key === "opening")
    return (
      <span className="inline-flex items-center gap-2">
        The rest: the school&apos;s own money
        <Hint label="the rest">Worked out by Raiz: what the school has, less what it owes.</Hint>
      </span>
    );
  if (!isKind(r.key)) return r.account;
  const kind = OPENING_KINDS[r.key].label;
  return (
    <>
      {r.who ? `${kind}: ${r.who}` : kind}
      {(r.dueOn || (r.what && r.what !== kind)) && (
        <span className="block text-xs text-muted-foreground">
          {r.what !== kind && r.what}
          {r.dueOn && (
            <>
              {r.what !== kind && ", "}due <DateText value={r.dueOn} />
            </>
          )}
        </span>
      )}
    </>
  );
}

/** Accounts › Setup (A10): the super admin's, once per institution; the categories are the accountant's and the admins'. */
export default async function BooksSetupPage({
  searchParams,
}: {
  searchParams: Promise<{ institution?: string | string[] }>;
}) {
  const user = await requireUser();
  const { institution } = await searchParams;
  const scope = await booksScope(user, typeof institution === "string" ? institution : undefined);
  if (!scope) notFound();
  const { all, one } = scope;
  const manages = authorize(user, "accounts.manage", { institutionId: one.id }).ok;
  const [s, offered] = await Promise.all([booksSetup(one.id), pickable(db(), one.id)]);

  const balanceOf = (id: string) => {
    const line = s.opening.find((r) => r.accountId === id);
    return line ? formatFils(Math.abs(line.fils)) : "";
  };
  const saved = s.opening.flatMap((r): OpeningRow[] =>
    isKind(r.key) && !r.advance
      ? [
          {
            kind: r.key,
            who: r.who ?? "",
            person: (OPENING_KINDS[r.key].who === "person" && r.person) || "",
            what: r.what === OPENING_KINDS[r.key].label ? "" : (r.what ?? ""),
            amount: formatFils(Math.abs(r.fils)),
            dueOn: r.dueOn ?? "",
          },
        ]
      : [],
  );
  // somebody the list names who has left since, or whose name was typed before people were picked, is still offered to it
  const gone = saved.filter((r) => r.person && !offered.some((p) => p.value === r.person));
  const people = [...offered, ...new Map(gone.map((r) => [r.person, { value: r.person, label: r.who }])).values()];
  // the order of the drawing: what the school has, then what it owes, the rest last
  const list = [...s.opening].sort((a, b) => Number(a.key === "opening") - Number(b.key === "opening") || Number(a.fils < 0) - Number(b.fils < 0)); // prettier-ignore
  const holders = offered.map((p) => (
    <option key={p.value} value={p.value}>
      {p.label}
    </option>
  ));
  const banks = s.money.filter((a) => a.type === "bank" && a.isActive);
  const lands = (a: BooksSetup["money"][number]) => {
    if (!a.isActive) return <Tag>Not in use</Tag>;
    if (a.type === "cash") return "Cash payments land here";
    if (a.type === "petty_cash") return `Held by ${a.holder}`;
    return banks.length === 1 ? "Account transfers land here" : "A bank account";
  };
  const unlock = (section: string) => unlockAction.bind(null, "books", section, one.id);

  return (
    <Page template="settings">
      <BooksHeader title="Settings" all={all} one={one} />
      <div className="flex flex-col gap-5">
        <LockSection
          key={`opening-${one.id}`}
          title="Go-live"
          // once a day is closed the list stays: an adjustment entry puts a mistake right
          closed={!manages || s.closed}
          onUnlock={unlock("opening")}
          onSave={saveOpeningAction.bind(null, one.id)}
          view={
            s.goLive ? (
              <div className="flex flex-col gap-4">
                <p className="text-sm">
                  Accounts starts on <DateText value={s.goLive} />
                  <br />
                  Financial year starts {formatYearStart(s.yearMonth)}
                </p>
                <Table
                  label="Opening balances"
                  testId="opening"
                  rows={list}
                  rowId={(r) => r.id}
                  empty={<EmptyState>No opening balances</EmptyState>}
                  columns={[
                    { key: "name", header: "Opening balance", cell: (r) => <OpeningName r={r} /> },
                    { key: "has", header: "Has", type: "fils", cell: (r) => (r.fils > 0 ? r.fils : "") },
                    { key: "owes", header: "Owes", type: "fils", cell: (r) => (r.fils < 0 ? -r.fils : "") },
                  ]}
                  totals={{
                    name: "Total",
                    has: <Money value={sumOf(list.filter((r) => r.fils > 0))} bare fils />,
                    owes: <Money value={sumOf(list.filter((r) => r.fils < 0))} bare fils />,
                  }}
                />
                <p className="text-sm text-muted-foreground">
                  Fee payments before this date are not brought in. Fees still owed stay in Fee collection.
                </p>
              </div>
            ) : (
              <EmptyState>
                {manages
                  ? "Accounts has not started here yet. Add the bank account below first, then choose the day it starts on and type the opening balances."
                  : "Accounts has not started here yet. A super admin chooses the day it starts on."}
              </EmptyState>
            )
          }
          fields={
            <OpeningFields
              goLive={s.goLive}
              yearMonth={s.yearMonth}
              advances={s.advances}
              openingId={s.openingId}
              accounts={[...s.money.filter((a) => a.isActive || balanceOf(a.id)), ...s.vat].map((a) => ({
                id: a.id,
                name: a.name,
                side: a.key === "vat_owed" ? -1 : 1,
                amount: balanceOf(a.id),
              }))}
              saved={saved}
              people={people}
            />
          }
        />

        <LockSection
          key={`money-${one.id}`}
          title="Money accounts"
          closed={!manages}
          onUnlock={unlock("money_accounts")}
          onSave={saveMoneyAccountsAction.bind(null, one.id)}
          view={
            <div className="flex flex-col gap-3">
              <Table
                label="Money accounts"
                phone="list"
                rows={s.money}
                rowId={(a) => a.id}
                empty={null}
                columns={[
                  { key: "name", header: "Account", cell: (a) => a.name },
                  { key: "lands", header: "What it is for", phone: "line", cell: lands },
                ]}
              />
              {banks.length > 1 && (
                <p className="text-sm text-muted-foreground">
                  With more than one bank account, an account transfer waits in To check until somebody says which
                  account it reached.
                </p>
              )}
            </div>
          }
          fields={
            <div className="flex flex-col gap-3">
              <Seen value={seenOf(s.money.filter((a) => a.type !== "cash"))} />
              <Table
                label="Money accounts"
                rows={s.money.filter((a) => a.type !== "cash")}
                rowId={(a) => a.id}
                empty={null}
                columns={[
                  {
                    key: "name",
                    header: "Account",
                    cell: (a) => (
                      <Input name={`name.${a.id}`} defaultValue={a.name} aria-label="Account" maxLength={80} required />
                    ),
                  },
                  {
                    key: "holder",
                    header: "Holder",
                    cell: (a) => {
                      // a name typed once, or somebody who has left since, stays until another is chosen
                      const listed = offered.some((p) => p.value === a.held);
                      return (
                        a.type === "petty_cash" && (
                          <Select
                            name={`holder.${a.id}`}
                            defaultValue={listed ? a.held! : ""}
                            aria-label={`${a.name}, holder`}
                          >
                            {!listed && <option value="">{a.holder}</option>}
                            {holders}
                          </Select>
                        )
                      );
                    },
                  },
                  {
                    key: "active",
                    header: "In use",
                    cell: (a) => (
                      <Checkbox name={`active.${a.id}`} defaultChecked={a.isActive} aria-label={`${a.name} in use`} />
                    ),
                  },
                ]}
                after={
                  <>
                    <AddRow
                      label="Add bank account"
                      colSpan={3}
                      cells={
                        <td colSpan={3}>
                          <Input name="newBank" aria-label="New bank account" placeholder="Bank name" maxLength={80} />
                        </td>
                      }
                    />
                    <AddRow
                      label="Add petty-cash box"
                      colSpan={3}
                      cells={
                        <>
                          <td>
                            <Input
                              name="newBox"
                              aria-label="New petty-cash box"
                              placeholder="Petty cash"
                              maxLength={80}
                            />
                          </td>
                          <td colSpan={2}>
                            <Select name="newBoxHolder" defaultValue="" aria-label="Holder of the new box">
                              <option value="">Holder</option>
                              {holders}
                            </Select>
                          </td>
                        </>
                      }
                    />
                  </>
                }
              />
              <p className="text-sm text-muted-foreground">
                A petty-cash box is a small box of cash for daily buying, held by one named person. It is filled by a
                transfer, each purchase is paid from it, and it is counted like the main cash.
              </p>
            </div>
          }
        />

        <LockSection
          key={`directors-${one.id}`}
          title="Directors"
          closed={!manages}
          onUnlock={unlock("directors")}
          onSave={saveDirectorsAction.bind(null, one.id)}
          view={
            s.directors.length ? (
              <ul className="divide-y text-sm">
                {s.directors.map((d) => (
                  <li key={d.id} className={`py-2 ${d.isActive ? "" : "text-muted-foreground"}`}>
                    {d.name} {!d.isActive && <Tag>Not in use</Tag>}
                  </li>
                ))}
              </ul>
            ) : (
              <EmptyState>No directors yet. A director is a name only, with no login.</EmptyState>
            )
          }
          fields={
            <>
              <Seen value={seenOf(s.directors)} />
              <NameFields
                label="Directors"
                add="Add director"
                rows={s.directors.map((d) => ({ ...d, name: d.name ?? "" }))}
              />
            </>
          }
        />

        <LockSection
          key={`categories-${one.id}`}
          title="Expense categories"
          fold
          summary={`${s.categories.filter((c) => c.isActive).length} in use`}
          onUnlock={unlock("categories")}
          onSave={saveCategoriesAction.bind(null, one.id)}
          view={
            <div className="flex flex-col gap-3">
              <ul className="flex flex-wrap gap-2">
                {s.categories.map((c) => (
                  <li key={c.id} className={c.isActive ? "" : "text-muted-foreground"}>
                    <Tag>{c.isActive ? c.name : `${c.name} (not in use)`}</Tag>
                  </li>
                ))}
              </ul>
              <p className="text-sm text-muted-foreground">One already used is switched off, never deleted.</p>
            </div>
          }
          fields={
            <>
              <Seen value={seenOf(s.categories)} />
              <NameFields
                label="Expense categories"
                add="Add category"
                rows={s.categories.map((c) => ({ ...c, fixed: !!c.key }))}
              />
            </>
          }
        />

        <LockSection
          key={`income-${one.id}`}
          title="Income categories"
          fold
          summary={`${s.income.filter((c) => c.isActive).length} in use`}
          onUnlock={unlock("income_categories")}
          onSave={saveIncomeCategoriesAction.bind(null, one.id)}
          view={
            <div className="flex flex-col gap-3">
              <Table
                label="Income categories"
                phone="list"
                testId="income-categories"
                rows={s.income}
                rowId={(c) => c.id}
                empty={null}
                columns={[
                  { key: "name", header: "Category", cell: (c) => c.name },
                  {
                    key: "about",
                    header: "What it is for",
                    phone: "line",
                    cell: (c) =>
                      (c.key && OWN_INCOME[c.key]) ||
                      (c.isActive ? `Added here${c.used ? "" : " · not used yet"}` : <Tag>Not in use</Tag>),
                  },
                ]}
              />
              <p className="text-sm text-muted-foreground">
                One already used is switched off, never deleted. A name has to be unique within its type only, so an
                income and an expense category may share one.
              </p>
            </div>
          }
          fields={
            <>
              <Seen value={seenOf(s.income)} />
              <NameFields
                label="Income categories"
                add="Add category"
                rows={s.income.map((c) => ({ ...c, fixed: !!c.key }))}
              />
            </>
          }
        />
      </div>
    </Page>
  );
}
