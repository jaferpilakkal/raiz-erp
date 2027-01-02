"use client";

import { Fragment, useEffect, useState, type ChangeEvent, type ReactNode } from "react";
import { ActionForm } from "@/components/ActionForm";
import { Journal } from "@/components/books/Journal";
import { Worked } from "@/components/books/Worked";
import { DocumentUpload } from "@/components/DocumentUpload";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { DateField } from "@/components/ui/date-field";
import { DateText } from "@/components/ui/date-text";
import { EmptyState } from "@/components/ui/empty-state";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Money } from "@/components/ui/money";
import { Select } from "@/components/ui/select";
import { addEntryAction } from "@/lib/actions/books";
import { canBe, categoriesOf, FORMS, formLines, moneyOf, journal, monthsOf, namer, namesOf, needsNote, openOf, payable, payeeOf, personOf, TO_CHECK, whoOf, type Answers, type Ask, type Choices, type FormKind, type MoneyOption } from "@/lib/books/forms"; // prettier-ignore
import { filsFrom, withTick } from "@/lib/books/money";
import { billTotals } from "@/lib/books/rules";
import { formatFils, formatMonth } from "@/lib/format";

/** What was typed into a form and not saved: going back to Add and opening it again finds it (not the file). */
const drafts = new Map<string, { v: Record<string, string>; ticks: string[]; hasVat: boolean }>();

/** A part that is seldom needed, folded: it opens, and stays open, once it holds something or must be filled. */
const Fold = ({ title, open, children }: { title: string; open: boolean; children: ReactNode }) => (
  <details
    ref={(el) => {
      if (el && open) el.open = true;
    }}
    onInvalidCapture={(e) => (e.currentTarget.open = true)}
    className="sm:col-span-2"
  >
    <summary className="cursor-pointer py-1 font-semibold text-primary">{title}</summary>
    <div className="grid gap-x-6 gap-y-4 pt-3 sm:grid-cols-2">{children}</div>
  </details>
);

/**
 * One Add form (A2). Everything typed is held in state, so a refused save keeps it; the journal entry beside it is the
 * lines the server will post, from the same `formLines`.
 */
export function EntryForm({
  kind,
  institutionId,
  today,
  choices,
  draft,
  money,
}: {
  /** Whose typed answers these are: one login, one institution, one form. */
  draft: string;
  kind: FormKind;
  institutionId: string;
  today: string;
  choices: Choices;
  /** The money account it opens with: the unmatched amount it resolves. */
  money?: string;
}) {
  const form = FORMS[kind];
  const [own, setV] = useState<Record<string, string>>(() => drafts.get(draft)?.v ?? {}); // only what was typed
  const v: Record<string, string> = { date: today, ...(money && { money }), ...own };
  const [ticks, setTicks] = useState<string[]>(() => drafts.get(draft)?.ticks ?? []);
  const [hasVat, setHasVat] = useState(() => drafts.get(draft)?.hasVat ?? false);
  const [round, setRound] = useState(0); // a new round empties the photo box too
  const clear = () => {
    setV({});
    setTicks([]);
    setHasVat(false);
    setRound((n) => n + 1);
  };
  useEffect(() => {
    if (Object.values(own).some(Boolean) || ticks.length || hasVat) drafts.set(draft, { v: own, ticks, hasVat });
    else drafts.delete(draft);
  }, [draft, own, ticks, hasVat]);
  /** Takes what is typed under the control's name; `drop` forgets figures that followed the old value. */
  const take =
    (...drop: string[]) =>
    (e: ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
      const { name, value } = e.target;
      setV((old) => ({ ...old, ...Object.fromEntries(drop.map((d) => [d, ""])), [name]: value }));
    };
  const typed = (name: string) => filsFrom(v[name] ?? "") ?? 0;

  // typed before VAT or as the total with it, the other one follows; the VAT and the amount that pays everything off are
  // offered, and stay correctable
  const corrected = v.vat ? typed("vat") : undefined;
  const figures = withTick(v.total ? { total: typed("total") } : { beforeVat: typed("beforeVat") }, hasVat, corrected);
  const { beforeVat } = figures;
  const worked = (fils: number) => (beforeVat ? formatFils(fils) : "");
  const bill = { ...figures, deduction: typed("deduction"), extra: typed("extra") };
  const chosen: Answers = { ...v, items: ticks, months: ticks, bill: beforeVat ? bill : undefined };
  const owed = Math.abs(openOf(kind, chosen, choices).reduce((sum, o) => sum + o.fils, 0));
  const amount = v.amount || (form.pays && owed ? formatFils(owed) : "");
  const answers: Answers = { ...chosen, fils: filsFrom(amount) ?? undefined };
  const lines = formLines(kind, answers, choices);
  const rows = lines ? journal(lines, namer(choices, whoOf(kind, answers, choices))) : [];
  const paysOff = form.pays || (kind === "transfer" && v.to && v.to === choices.other?.id);
  const backTooMuch = kind === "from_supplier" && owed > 0 && beforeVat + bill.vat > owed;
  const tooMuch = paysOff && (answers.fils ?? 0) > owed ? `Not more than ${formatFils(owed)}.` : undefined;

  // a VAT return: what the books say for the months ticked, and the gap to what is typed
  const settled = monthsOf(chosen, choices);
  const inMonths = (k: "owed" | "reclaim") => settled.reduce((sum, m) => sum + m[k], 0);
  const booksSay = (inMonths("owed") - inMonths("reclaim")) * (form.moves === "in" ? -1 : 1);
  const gap = settled.length && answers.fils !== undefined ? answers.fils - booksSay : null;

  const offered = payable(kind, choices);
  const parties = [...new Map(offered.flatMap((o) => (payeeOf(o) ? [[payeeOf(o)!, o.who ?? o.what]] : [])))];
  if (form.pays && !parties.length) return <EmptyState>{kind === "pay_bill" ? "No open bills" : "None"}</EmptyState>;
  if (kind === "paid_for_other" && !choices.other) return <EmptyState>Accounts not started</EmptyState>;

  const closed = choices.vat.months;
  if (form.settles && !closed.length) return <EmptyState>No closed months to settle</EmptyState>;

  const select = (name: Ask, label: string, options: { value: string; label: string }[]) => (
    <Field label={label} required>
      <Select name={name} value={v[name] ?? ""} onChange={take()} required>
        <option value="">Choose</option>
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </Select>
    </Field>
  );
  const text = (name: string, label: string, optional?: boolean, max = 160) => (
    <Field label={label} required={!optional}>
      <Input
        name={name}
        value={v[name] ?? ""}
        onChange={take()}
        required={!optional}
        maxLength={max}
        autoComplete="off"
      />
    </Field>
  );
  const sum = (
    name: string,
    label: string,
    value: string,
    props: { error?: string | false; drop?: string[]; optional?: boolean } = {},
  ) => (
    <Field label={`${label} (AED)`} required={!props.optional} error={props.error}>
      <Input
        name={name}
        value={value}
        onChange={take(...(props.drop ?? []))}
        required={!props.optional}
        inputMode="decimal"
        autoComplete="off"
        className="tabular-nums"
      />
    </Field>
  );
  const withLeft = (of: MoneyOption[]) =>
    of.map((o) => ({
      ...o,
      label: o.left === undefined ? o.label : `${o.label} (${formatFils(Math.abs(o.left))} left)`,
    }));

  const draw = ({ ask, label, optional }: (typeof form.fields)[number]): ReactNode => {
    switch (ask) {
      case "date":
        return (
          <Field label={label} required>
            <DateField name="date" value={v.date ?? ""} onChange={take()} max={today} required />
          </Field>
        );
      case "invoiceDate":
        return (
          <Field label={label} required={!optional}>
            <DateField
              name="invoiceDate"
              value={v.invoiceDate ?? v.date ?? ""}
              onChange={take()}
              max={today}
              required={!optional}
            />
          </Field>
        );
      case "category":
        return select(ask, label, categoriesOf(kind, choices));
      case "dueOn":
        return (
          <Field label={label}>
            <DateField name="dueOn" value={v.dueOn ?? ""} onChange={take()} />
          </Field>
        );
      case "person":
        return select(ask, label, choices.people);
      case "money": {
        const money = withLeft(moneyOf(kind, chosen, choices));
        if (kind !== "expense") return select(ask, label, money);
        return (
          <>
            {select(ask, label, [...money, ...choices.people])}
            {personOf(kind, chosen, choices) && (
              <Worked label="Balance">
                <Money value={owed} fils />
              </Worked>
            )}
          </>
        );
      }
      case "to":
        return select(ask, label, [
          ...withLeft(choices.money.filter((o) => canBe("into", o) && o.value !== v.money)),
          ...(choices.other ? [{ value: choices.other.id, label: choices.other.name }] : []),
          { value: TO_CHECK, label: choices.names.to_check ?? "Unmatched" },
        ]);
      case "party": {
        const pays = form.pays!;
        const theirs = offered.filter((o) => payeeOf(o) === v.party);
        return (
          <>
            <Field label={label} required>
              <Select
                name="party"
                value={v.party ?? ""}
                required
                onChange={(e) => {
                  take("amount")(e);
                  const own = offered.filter((o) => payeeOf(o) === e.target.value);
                  setTicks(own.length === 1 ? [own[0]!.item] : []);
                }}
              >
                <option value="">Choose</option>
                {parties.map(([id, who]) => (
                  <option key={id} value={id}>
                    {who}
                  </option>
                ))}
              </Select>
            </Field>
            {pays.ticks ? (
              theirs.length > 0 && (
                <fieldset className="grid content-start gap-1 text-sm">
                  <legend className="mb-1 font-semibold">{pays.total}</legend>
                  {theirs.map((o) => (
                    <Checkbox
                      key={o.item}
                      name={`item.${o.item}`}
                      checked={ticks.includes(o.item)}
                      onChange={(e) => {
                        setTicks((t) => (e.target.checked ? [...t, o.item] : t.filter((x) => x !== o.item)));
                        setV((old) => ({ ...old, amount: "" }));
                      }}
                      label={
                        <>
                          {o.what}
                          {o.dueOn && (
                            <>
                              , due <DateText value={o.dueOn} />
                            </>
                          )}
                          , <Money value={Math.abs(o.fils)} fils />
                        </>
                      }
                    />
                  ))}
                </fieldset>
              )
            ) : (
              <Worked label={pays.total}>{v.party && <Money value={owed} fils />}</Worked>
            )}
          </>
        );
      }
      case "other":
        return <Worked label={label}>{choices.other!.name}</Worked>;
      case "months":
        return (
          <>
            <fieldset className="grid content-start gap-1 text-sm sm:col-span-2">
              <legend className="mb-1 font-semibold">{label}</legend>
              <div className="flex flex-wrap gap-x-6 gap-y-1">
                {closed.map(({ month }) => (
                  <Checkbox
                    key={month}
                    name={`month.${month}`}
                    label={formatMonth(month)}
                    checked={ticks.includes(month)}
                    onChange={(e) => setTicks((t) => (e.target.checked ? [...t, month] : t.filter((x) => x !== month)))}
                  />
                ))}
              </div>
            </fieldset>
            <Worked label="VAT payable">
              <Money value={inMonths("owed")} fils />
            </Worked>
            <Worked label="VAT receivable">
              <Money value={inMonths("reclaim")} fils />
            </Worked>
            <Worked label={form.settles!}>
              <Money value={booksSay} fils />
            </Worked>
          </>
        );
      case "amount":
        return (
          <>
            {sum("amount", label, amount, { error: tooMuch })}
            {form.settles && (
              <Worked label="VAT difference">{gap !== null && <Money value={Math.abs(gap)} fils />}</Worked>
            )}
          </>
        );
      case "figures":
        return (
          <>
            {sum("beforeVat", label, v.total ? worked(beforeVat) : (v.beforeVat ?? ""), {
              drop: ["vat", "total"],
              error: backTooMuch && `Not more than the bill has left, ${formatFils(owed)} with VAT.`,
            })}
            <div className="grid content-start gap-1 text-sm">
              <Checkbox
                label="VAT 5%"
                checked={hasVat}
                onChange={(e) => {
                  setHasVat(e.target.checked);
                  setV((old) => ({ ...old, vat: "" }));
                }}
              />
              {hasVat && (
                <Input
                  name="vat"
                  value={v.vat || worked(bill.vat)}
                  onChange={take()}
                  inputMode="decimal"
                  autoComplete="off"
                  aria-label="VAT (AED)"
                  className="tabular-nums"
                />
              )}
            </div>
            {sum("total", "Total", v.total || worked(beforeVat + bill.vat), { drop: ["vat", "beforeVat"] })}
          </>
        );
      case "extras":
        return (
          <Fold title={label} open={!!(v.deduction || v.extra)}>
            {sum("deduction", "Deduction", v.deduction ?? "", { optional: true })}
            {text("deductionReason", "Deduction reason", !bill.deduction)}
            {sum("extra", "Extra charges", v.extra ?? "", { optional: true })}
            {text("extraReason", "Charges reason", !bill.extra)}
            <Worked label="Net expense">
              <Money value={billTotals(bill).net} fils />
            </Worked>
          </Fold>
        );
      case "photo":
        return <DocumentUpload docKey="bill" label={label} />;
      case "who":
        return (
          <Field label={label} required={!optional}>
            <Input
              name="who"
              value={v.who ?? ""}
              onChange={take()}
              list="known-names"
              required
              maxLength={120}
              autoComplete="off"
            />
          </Field>
        );
      case "note": {
        const needed = !optional || needsNote(kind, chosen, choices);
        return (
          <Fold title={label} open={needed || !!v.note}>
            <Input
              name="note"
              value={v.note ?? ""}
              onChange={take()}
              required={needed}
              maxLength={300}
              autoComplete="off"
              aria-label={label}
              className="sm:col-span-2"
            />
          </Fold>
        );
      }
      case "reference":
        return text(ask, label, optional, 60);
      case "what":
      case "purchasedFrom":
        return text(ask, label, optional, ask === "what" ? 160 : 120);
    }
  };

  return (
    <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,40rem)_18rem]">
      <ActionForm
        action={async (prev, data) => {
          const r = await addEntryAction(institutionId, prev, data);
          if (r.ok) {
            drafts.delete(draft); // here too: a form already left runs no effect
            clear();
          }
          return r;
        }}
        keeps
        submit="Save"
        primary
        after={
          <Button type="button" variant="secondary" onClick={clear}>
            Cancel
          </Button>
        }
      >
        <input type="hidden" name="form" value={kind} />
        <datalist id="known-names">
          {namesOf(kind, choices).map((n) => (
            <option key={n} value={n} />
          ))}
        </datalist>
        <div key={round} className="grid w-full gap-x-6 gap-y-4 sm:grid-cols-2">
          {form.fields.map((f) => (
            <Fragment key={f.ask}>{draw(f)}</Fragment>
          ))}
        </div>
      </ActionForm>
      <Journal rows={rows} />
    </div>
  );
}
