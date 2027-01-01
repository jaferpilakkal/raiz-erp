"use client";

import { Fragment, useState, type ChangeEvent, type ReactNode } from "react";
import { ActionForm } from "@/components/ActionForm";
import { Sides } from "@/components/books/Sides";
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
import { canBe, categoriesOf, FORMS, formLines, moneyOf, monthsOf, namesOf, needsNote, openOf, payable, payeeOf, personOf, sides, TO_CHECK, whoOf, type Answers, type Ask, type Choices, type FormKind, type MoneyOption } from "@/lib/books/forms"; // prettier-ignore
import { filsFrom, withTick } from "@/lib/books/money";
import { billTotals } from "@/lib/books/rules";
import { formatFils, formatMonth } from "@/lib/format";

/**
 * One Add form (A2). Everything typed is held in state, so a refused save keeps it; the two sides under it are the
 * lines the server will post, from the same `formLines`.
 */
export function EntryForm({
  kind,
  institutionId,
  today,
  choices,
}: {
  kind: FormKind;
  institutionId: string;
  today: string;
  choices: Choices;
}) {
  const form = FORMS[kind];
  const [v, setV] = useState<Record<string, string>>({ date: today });
  const [ticks, setTicks] = useState<string[]>([]);
  const [hasVat, setHasVat] = useState(false);
  const [round, setRound] = useState(0); // a new round empties the photo box too
  const clear = () => {
    setV({ date: today });
    setTicks([]);
    setHasVat(false);
    setRound((n) => n + 1);
  };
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
  const shown = lines && sides(lines, choices, whoOf(kind, answers, choices));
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
  if (form.pays && !parties.length) return <EmptyState>{form.pays.none}</EmptyState>;
  if (kind === "paid_for_other" && !choices.other)
    return <EmptyState>The other institution has not started Accounts yet.</EmptyState>;

  const { months: closed, open: openMonth } = choices.vat;
  if (form.settles && !closed.length)
    return (
      <EmptyState>
        Every closed month is settled. {formatMonth(openMonth)} is not closed yet: close it in Bank match &amp; month
        close.
      </EmptyState>
    );

  const select = (name: Ask, label: string, options: { value: string; label: string }[], hint?: string) => (
    <Field label={label} required hint={hint}>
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
    props: { error?: string | false; drop?: string[]; optional?: boolean; hint?: string } = {},
  ) => (
    <Field label={`${label} (AED)`} required={!props.optional} error={props.error} hint={props.hint}>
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
            {select(ask, label, [...money, ...choices.people], "A money account, or a person who used their own money")}
            {personOf(kind, chosen, choices) && (
              <Worked label="Owes the school now, from Give money to a person only">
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
          { value: TO_CHECK, label: choices.names.to_check ?? "To check" },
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
              <Worked label={pays.total}>{v.party ? <Money value={owed} fils /> : "Choose who first"}</Worked>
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
              <span className="text-xs text-muted-foreground">
                Any closed month not settled yet. {formatMonth(openMonth)} is not closed yet.
              </span>
            </fieldset>
            <Worked label="VAT owed in those months">
              <Money value={inMonths("owed")} fils />
            </Worked>
            <Worked label="VAT to reclaim in those months">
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
            {sum("amount", label, amount, { error: tooMuch, hint: form.settles && "As on the return" })}
            {form.settles && (
              <Worked
                label="VAT difference"
                hint={
                  gap
                    ? `${form.moves === "in" ? "Received" : "Paid"} ${gap > 0 ? "more" : "less"} than the books say`
                    : undefined
                }
              >
                {gap === null ? "Tick the months and type the amount first" : <Money value={Math.abs(gap)} fils />}
              </Worked>
            )}
          </>
        );
      case "figures":
        return (
          <>
            {sum("beforeVat", label, v.total ? worked(beforeVat) : (v.beforeVat ?? ""), {
              drop: ["vat", "total"],
              hint: "or type the total",
              error: backTooMuch && `Not more than the bill has left, ${formatFils(owed)} with VAT.`,
            })}
            <div className="grid content-start gap-1 text-sm">
              <Checkbox
                label="VAT applicable, 5%"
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
                  aria-label="VAT (AED), can be corrected"
                  className="tabular-nums"
                />
              )}
            </div>
            {sum(
              "total",
              `${kind === "income_later" ? "Total to collect" : form.moves === "in" ? "Total received" : "Total"}${hasVat ? ", with VAT" : ""}`,
              v.total || worked(beforeVat + bill.vat),
              { drop: ["vat", "beforeVat"], hint: "or type this first" },
            )}
          </>
        );
      case "extras":
        return (
          <>
            {sum("deduction", "Deduction", v.deduction ?? "", { optional: true })}
            {text("deductionReason", "Why part of the bill is not paid", !bill.deduction)}
            {sum("extra", "Extra charges", v.extra ?? "", { optional: true })}
            {text("extraReason", "What they are for", !bill.extra)}
            <Worked label="Net expense">
              <Money value={billTotals(bill).net} fils />
            </Worked>
          </>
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
      case "note":
        return text("note", label, optional && !needsNote(kind, chosen, choices), 300);
      case "reference":
        return text(ask, label, optional, 60);
      case "what":
      case "purchasedFrom":
        return text(ask, label, optional, ask === "what" ? 160 : 120);
    }
  };

  return (
    <ActionForm
      action={async (prev, data) => {
        const r = await addEntryAction(institutionId, prev, data);
        if (r.ok) clear();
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
      {form.note && <p className="w-full text-sm text-muted-foreground">{form.note}</p>}
      <Sides label="What will be saved" to={shown?.to ?? []} from={shown?.from ?? []} />
    </ActionForm>
  );
}
